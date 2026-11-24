<?php
namespace App\Service;

/** Converts the original two-level schema into one owner-scoped list per former project. */
final class Migrator
{
    public function migrate(\PDO $db): void
    {
        $sqlite = $db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite';
        if (!$sqlite && (int)$db->query("SELECT GET_LOCK('capstone_schema_migration', 30)")->fetchColumn() !== 1) {
            throw new \RuntimeException('Another schema migration is running.');
        }
        try {
            $sql = file_get_contents(dirname(__DIR__, 2).'/migrations/001_initial.sql');
            $db->exec($this->sql($sql, $sqlite));
            $db->exec('CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(80) PRIMARY KEY)');
            $swapped=(bool)$db->query("SELECT COUNT(*) FROM schema_migrations WHERE version='002_flat_lists'")->fetchColumn();
            if ($this->exists($db, 'projects', $sqlite)) {
                // A retry after the atomic table swap only needs legacy cleanup.
                if (!$swapped && !$this->exists($db, 'legacy_tasks', $sqlite)) {
                    $db->exec('INSERT INTO lists (id,user_id,name,description,color,icon) SELECT p.id,p.user_id,p.name,p.description,p.color,p.icon FROM projects p WHERE NOT EXISTS (SELECT 1 FROM lists l WHERE l.id=p.id)');
                    $conflicts = $db->query('SELECT COUNT(*) FROM projects p JOIN lists l ON l.id=p.id WHERE l.user_id<>p.user_id OR l.name<>p.name OR l.description<>p.description OR l.color<>p.color OR l.icon<>p.icon')->fetchColumn();
                    if ((int)$conflicts) throw new \RuntimeException('List IDs conflict with legacy data; migration stopped.');
                    $db->exec($this->sql('CREATE TABLE IF NOT EXISTS tasks_flat (
                        id INTEGER PRIMARY KEY AUTO_INCREMENT,
                        list_id INTEGER NOT NULL,
                        title VARCHAR(240) NOT NULL,
                        description TEXT NOT NULL,
                        status VARCHAR(20) NOT NULL,
                        priority VARCHAR(10) NOT NULL,
                        due_date DATE NULL,
                        FOREIGN KEY (list_id) REFERENCES lists(id) ON DELETE CASCADE
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;', $sqlite));
                    $db->exec('DELETE FROM tasks_flat');
                    $db->exec('INSERT INTO tasks_flat (id,list_id,title,description,status,priority,due_date) SELECT t.id,l.project_id,t.title,t.description,t.status,t.priority,t.due_date FROM tasks t JOIN task_lists l ON l.id=t.list_id');
                    if ((int)$db->query('SELECT COUNT(*) FROM tasks_flat')->fetchColumn() !== (int)$db->query('SELECT COUNT(*) FROM tasks')->fetchColumn()) {
                        throw new \RuntimeException('Task count mismatch; original tables remain intact.');
                    }
                    if ($sqlite) {
                        $db->beginTransaction();
                        try {
                            $db->exec('ALTER TABLE tasks RENAME TO legacy_tasks');
                            $db->exec('ALTER TABLE tasks_flat RENAME TO tasks');
                            $db->commit();
                        } catch (\Throwable $e) { $db->rollBack(); throw $e; }
                    } else {
                        $db->exec('RENAME TABLE tasks TO legacy_tasks, tasks_flat TO tasks');
                    }
                }
                $db->exec("INSERT INTO schema_migrations(version) SELECT '002_flat_lists' WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version='002_flat_lists')");
                $db->exec('DROP TABLE IF EXISTS legacy_tasks');
                $db->exec('DROP TABLE IF EXISTS task_lists');
                $db->exec('DROP TABLE projects');
            }
            if($sqlite){$columns=$db->query('PRAGMA table_info(lists)')->fetchAll(\PDO::FETCH_COLUMN,1);$hasFavorite=in_array('is_favorite',$columns,true);}
            else{$hasFavorite=(bool)$db->query("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='lists' AND COLUMN_NAME='is_favorite'")->fetchColumn();}
            if(!$hasFavorite)$db->exec('ALTER TABLE lists ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0');
            if(!(bool)$db->query("SELECT COUNT(*) FROM schema_migrations WHERE version='003_favorites_three_statuses'")->fetchColumn()){
                $db->exec("UPDATE tasks SET status='Backlog' WHERE status='To do'");
                if(!$sqlite)$db->exec("ALTER TABLE tasks ALTER COLUMN status SET DEFAULT 'Backlog'");
                $db->exec("INSERT INTO schema_migrations(version) VALUES ('003_favorites_three_statuses')");
            }
            if(!(bool)$db->query("SELECT COUNT(*) FROM schema_migrations WHERE version='004_normalized_list_names'")->fetchColumn()){
                $rename=$db->prepare('UPDATE lists SET name=? WHERE id=?');
                foreach($db->query('SELECT id,name FROM lists')->fetchAll(\PDO::FETCH_ASSOC) as $list){$name=ListName::normalize($list['name']);$rename->execute([$name!==''?$name:'list-'.$list['id'],$list['id']]);}
                $db->exec("INSERT INTO schema_migrations(version) VALUES ('004_normalized_list_names')");
            }
            if($sqlite){$hasName=in_array('name',$db->query('PRAGMA table_info(users)')->fetchAll(\PDO::FETCH_COLUMN,1),true);}
            else{$hasName=(bool)$db->query("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='name'")->fetchColumn();}
            if(!$hasName)$db->exec("ALTER TABLE users ADD COLUMN name VARCHAR(120) NOT NULL DEFAULT ''");
            if(!(bool)$db->query("SELECT COUNT(*) FROM schema_migrations WHERE version='005_account_workspace_onboarding'")->fetchColumn()){
                // Preserve access for existing accounts; new registrations begin without a workspace.
                $db->exec("INSERT INTO workspaces(user_id,name,description) SELECT u.id,'Altitude','' FROM users u WHERE NOT EXISTS(SELECT 1 FROM workspaces w WHERE w.user_id=u.id)");
                $db->exec("INSERT INTO schema_migrations(version) VALUES('005_account_workspace_onboarding')");
            }
            if($sqlite){$hasColor=in_array('color',$db->query('PRAGMA table_info(workspaces)')->fetchAll(\PDO::FETCH_COLUMN,1),true);}
            else{$hasColor=(bool)$db->query("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='workspaces' AND COLUMN_NAME='color'")->fetchColumn();}
            if(!$hasColor)$db->exec("ALTER TABLE workspaces ADD COLUMN color VARCHAR(7) NOT NULL DEFAULT '#9271df'");
            if(!(bool)$db->query("SELECT COUNT(*) FROM schema_migrations WHERE version='006_multiple_workspaces'")->fetchColumn()) {
                if($sqlite) {
                    $db->exec("CREATE TABLE workspaces_multi (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name VARCHAR(120) NOT NULL, description TEXT NOT NULL, color VARCHAR(7) NOT NULL DEFAULT '#9271df', FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE)");
                    $db->exec('INSERT INTO workspaces_multi SELECT id,user_id,name,description,color FROM workspaces');
                    $db->exec('DROP TABLE workspaces');
                    $db->exec('ALTER TABLE workspaces_multi RENAME TO workspaces');
                } else {
                    $indexes=$db->query("SHOW INDEX FROM workspaces WHERE Column_name='user_id' AND Non_unique=0")->fetchAll(\PDO::FETCH_ASSOC);
                    if($indexes) {
                        $db->exec('CREATE INDEX workspace_owner ON workspaces(user_id)');
                        foreach($indexes as $index) { $key=str_replace('`','``',$index['Key_name']); $db->exec("ALTER TABLE workspaces DROP INDEX `$key`"); }
                    }
                }
                $db->exec('ALTER TABLE lists ADD COLUMN workspace_id INTEGER NULL REFERENCES workspaces(id)');
                $db->exec('UPDATE lists SET workspace_id=(SELECT MIN(w.id) FROM workspaces w WHERE w.user_id=lists.user_id)');
                $db->exec('CREATE INDEX lists_workspace ON lists(workspace_id)');
                $db->exec("INSERT INTO schema_migrations(version) VALUES('006_multiple_workspaces')");
            }
            if(!(bool)$db->query("SELECT COUNT(*) FROM schema_migrations WHERE version='007_account_avatar'")->fetchColumn()) {
                if($sqlite) $columns=$db->query('PRAGMA table_info(users)')->fetchAll(\PDO::FETCH_COLUMN,1);
                else $columns=$db->query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users'")->fetchAll(\PDO::FETCH_COLUMN);
                if(!in_array('avatar',$columns,true)) $db->exec('ALTER TABLE users ADD COLUMN avatar TEXT NULL');
                $db->exec("INSERT INTO schema_migrations(version) VALUES('007_account_avatar')");
            }
            foreach (['lists','tasks'] as $table) {
                $columns=$sqlite?$db->query("PRAGMA table_info($table)")->fetchAll(\PDO::FETCH_COLUMN,1):$db->query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='$table'")->fetchAll(\PDO::FETCH_COLUMN);
                if(!in_array('position',$columns,true)) {
                    $db->exec("ALTER TABLE $table ADD COLUMN position INTEGER NOT NULL DEFAULT 0");
                    $db->exec("UPDATE $table SET position=id");
                }
            }
            $columns=$sqlite?$db->query('PRAGMA table_info(lists)')->fetchAll(\PDO::FETCH_COLUMN,1):$db->query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='lists'")->fetchAll(\PDO::FETCH_COLUMN);
            if(!in_array('favorite_position',$columns,true)) {
                $db->exec('ALTER TABLE lists ADD COLUMN favorite_position INTEGER NOT NULL DEFAULT 0');
                $db->exec('UPDATE lists SET favorite_position=position');
            }
        } finally {
            if (!$sqlite) $db->query("SELECT RELEASE_LOCK('capstone_schema_migration')");
        }
    }
    private function exists(\PDO $db, string $table, bool $sqlite): bool
    {
        $s=$db->prepare($sqlite ? "SELECT name FROM sqlite_master WHERE type='table' AND name=?" : 'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?');
        $s->execute([$table]);
        return $s->fetchColumn() !== false;
    }
    private function sql(string $sql, bool $sqlite): string
    {
        if (!$sqlite) return $sql;
        $sql=str_replace('INTEGER PRIMARY KEY AUTO_INCREMENT','INTEGER PRIMARY KEY AUTOINCREMENT',$sql);
        $sql=str_replace(' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4','',$sql);
        return preg_replace('/,\s*INDEX tokens_family \(family\),\s*INDEX tokens_expiry \(expires_at\)/','',$sql);
    }
}
