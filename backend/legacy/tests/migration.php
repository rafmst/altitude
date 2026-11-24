<?php
require dirname(__DIR__).'/vendor/autoload.php';
use App\Service\Migrator;
$dsn=getenv('TEST_MYSQL_DSN')?:'sqlite::memory:';
$db=new PDO($dsn,getenv('TEST_MYSQL_USER')?:null,getenv('TEST_MYSQL_PASSWORD')?:null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
$sqlite=str_starts_with($dsn,'sqlite:');
if($sqlite)$db->exec('PRAGMA foreign_keys=ON');
else foreach(['auth_attempts','tokens','tasks','lists','workspaces','task_lists','projects','schema_migrations','users'] as $table)$db->exec("DROP TABLE IF EXISTS $table");
$sql=file_get_contents(__DIR__.'/fixtures/legacy_schema.sql');
if($sqlite){
$sql=str_replace('INTEGER PRIMARY KEY AUTO_INCREMENT','INTEGER PRIMARY KEY AUTOINCREMENT',$sql);
$sql=str_replace(' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4','',$sql);
$sql=preg_replace('/,\s*INDEX tokens_family \(family\),\s*INDEX tokens_expiry \(expires_at\)/','',$sql);
}
$db->exec($sql);
$db->exec("INSERT INTO users VALUES (1,'one@example.com','hash'),(2,'two@example.com','hash')");
$db->exec("INSERT INTO projects VALUES (1,1,'Personal','# description','#9271df','✳'),(2,2,'Private','description','#123456','◈'),(3,1,'Empty','no children','#69a68d','❋')");
$db->exec("INSERT INTO task_lists VALUES (10,1,'First child'),(11,1,'Second child'),(12,2,'Private child')");
$db->exec("INSERT INTO tasks VALUES (7,10,'First','Description one','Done','High','2026-12-01'),(8,11,'Second','Description two','In progress','Low',NULL),(9,12,'Private','Private details','To do','None',NULL)");
$old=$db->query('SELECT * FROM tasks ORDER BY id')->fetchAll(PDO::FETCH_ASSOC);
$users=$db->query('SELECT id,email,password_hash FROM users ORDER BY id')->fetchAll(PDO::FETCH_ASSOC);
$migrator=new Migrator();$migrator->migrate($db);$db->exec('UPDATE lists SET is_favorite=1 WHERE id=1');$migrator->migrate($db);
function ensure(bool $ok,string $message):void{if(!$ok)throw new RuntimeException($message);}
ensure((int)$db->query('SELECT COUNT(*) FROM lists')->fetchColumn()===3,'All top-level records, including empty ones, survive');
ensure((int)$db->query('SELECT is_favorite FROM lists WHERE id=1')->fetchColumn()===1,'Favorites preserved on migration rerun');
ensure($db->query('SELECT name FROM lists WHERE id=1')->fetchColumn()==='personal','Existing names normalized');
$new=$db->query('SELECT * FROM tasks ORDER BY id')->fetchAll(PDO::FETCH_ASSOC);
foreach($old as $i=>$task){$task['list_id']=$i===2?2:1;$task['position']=$task['id'];if($task['status']==='To do')$task['status']='Backlog';ensure($new[$i]===$task,'Task details and IDs preserved; former children merged');}
ensure($db->query('SELECT id,email,password_hash FROM users ORDER BY id')->fetchAll(PDO::FETCH_ASSOC)===$users,'Accounts preserved');
ensure($db->query("SELECT color FROM lists WHERE id=1")->fetchColumn()==='#9271df','Colors preserved');
ensure((int)$db->query($sqlite?"SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('projects','task_lists','legacy_tasks','tasks_flat')":"SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('projects','task_lists','legacy_tasks','tasks_flat')")->fetchColumn()===0,'No hierarchy tables remain');
$db->exec("INSERT INTO lists(user_id,name,description,color,icon) VALUES(1,'New','','#000000','✳')");
ensure((int)$db->lastInsertId()>3,'List sequence continues beyond retained IDs');
$db->exec('DELETE FROM lists WHERE id=1');
ensure((int)$db->query('SELECT COUNT(*) FROM tasks')->fetchColumn()===1,'New list foreign key cascades');
ensure(!$sqlite || $db->query('PRAGMA foreign_key_check')->fetchAll()===[],'No broken foreign keys');
// Exercise upgrading an existing flat installation that predates favorites.
$db->exec('ALTER TABLE lists DROP COLUMN is_favorite');
$db->exec("DELETE FROM schema_migrations WHERE version='003_favorites_three_statuses'");
$db->exec("UPDATE tasks SET status='To do'");
$migrator->migrate($db);
ensure((int)$db->query('SELECT SUM(is_favorite) FROM lists')->fetchColumn()===0,'Existing flat lists start unfavorited');
ensure($db->query("SELECT status FROM tasks LIMIT 1")->fetchColumn()==='Backlog','Existing flat To do tasks migrate to Backlog');
ensure($db->query('SELECT avatar FROM users LIMIT 1')->fetchColumn()===null,'Existing users default to no custom avatar');
$db->exec("UPDATE users SET avatar='saved-avatar' WHERE id=1");
$db->exec("UPDATE tasks SET position=42 WHERE id=9");
$db->exec("UPDATE lists SET position=43,favorite_position=44 WHERE id=2");
$migrator->migrate($db);
ensure((int)$db->query('SELECT position FROM tasks WHERE id=9')->fetchColumn()===42,'Rerunning migration preserves custom task order');
ensure((int)$db->query('SELECT favorite_position FROM lists WHERE id=2')->fetchColumn()===44,'Rerunning migration preserves independent favorite order');
ensure((int)$db->query('SELECT position FROM lists WHERE id=2')->fetchColumn()===43,'Rerunning migration preserves custom list order');
ensure($db->query('SELECT avatar FROM users WHERE id=1')->fetchColumn()==='saved-avatar','Rerunning migration preserves avatars');
echo "PASS: legacy migration preserves tasks, list identity, ownership and metadata; flattens children; supports reruns and cascading deletes (".($sqlite?'SQLite':'MySQL').").\n";
