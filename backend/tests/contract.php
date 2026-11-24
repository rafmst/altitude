<?php
// Black-box parity suite retained from the PHP API. Requires PHP CLI + PDO pgsql.
// TEST_POSTGRES_DSN must name a dedicated disposable database; never production.
$dsn=getenv('TEST_POSTGRES_DSN');
if(!$dsn || !getenv('TEST_API_URL'))throw new RuntimeException('Set TEST_POSTGRES_DSN and TEST_API_URL for a disposable test database/API.');
final class TestDatabase {
 private PDO $pdo;
 function __construct(string $dsn){$this->pdo=new PDO($dsn,getenv('TEST_POSTGRES_USER')?:'altitude',getenv('TEST_POSTGRES_PASSWORD')?:'altitude_local_only',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);}
 function get():PDO{return $this->pdo;}
 function rows(string $sql,array $args=[]):array{$s=$this->pdo->prepare($sql);$s->execute($args);return $s->fetchAll();}
 function run(string $sql,array $args=[]):int{$s=$this->pdo->prepare($sql);$s->execute($args);return $s->rowCount();}
}
$db=new TestDatabase($dsn);$db->run('TRUNCATE auth_attempts,tokens,tasks,lists,workspaces,users RESTART IDENTITY CASCADE');
$checks=0;$workspaceScope=null;$sqlite=false;
function req(string $path,string $method='GET',array $body=[],?string $token=null,?string $cookie=null,int $status=200):array{
 global $checks,$workspaceScope;
 $headers=['Content-Type: application/json'];if($token)$headers[]='Authorization: Bearer '.$token;if($cookie)$headers[]='Cookie: height_refresh='.$cookie;
 $context=stream_context_create(['http'=>['method'=>$method,'header'=>implode("\r\n",$headers),'content'=>$method==='GET'?'':json_encode((object)$body),'ignore_errors'=>true,'timeout'=>30]]);
 $raw=file_get_contents(rtrim(getenv('TEST_API_URL'),'/').'/'.$path.($workspaceScope?'?workspace_id='.$workspaceScope:''),false,$context);
 $responseHeaders=function_exists('http_get_last_response_headers')?http_get_last_response_headers():(get_defined_vars()['http_response_header']??[]);
 preg_match('#HTTP/\S+ (\d+)#',$responseHeaders[0],$match);$actual=(int)$match[1];
 if($actual!==$status)throw new RuntimeException("$method $path expected $status: $actual $raw");$checks++;
 $refresh=null;foreach($responseHeaders as $header)if(preg_match('/^Set-Cookie: height_refresh=([^;]*)/i',$header,$m))$refresh=$m[1];
 return [json_decode($raw,true),$refresh];
}
function verify(bool $ok,string $message):void{global $checks;if(!$ok)throw new RuntimeException($message);$checks++;}
req('workspace',status:401);req('auth/register','POST',['email'=>'bad','password'=>'short'],status:422);
[$a,$ar]=req('auth/register','POST',['name'=>'Alex Example','email'=>'a@example.com','password'=>'test-password-123','confirm_password'=>'test-password-123']);$at=$a['access_token'];
[$b,$br]=req('auth/register','POST',['name'=>'Blair Example','email'=>'b@example.com','password'=>'test-password-123','confirm_password'=>'test-password-123']);$bt=$b['access_token'];
[$beforeSetup]=req('workspace',token:$at);verify($beforeSetup['workspace']===null,'New accounts must create a workspace');verify($beforeSetup['user']['name']==='Alex Example','Account name persisted');
req('lists','POST',['name'=>'Too early'],$at,status:409);
req('workspaces','POST',['name'=>'   '],$at,status:422);
[$home]=req('workspaces','POST',['name'=>'Alex’s studio','description'=>'A place for ideas','color'=>'#69a68d'],$at,status:201);
req('workspaces','POST',['name'=>'Second space'],$at,status:201);
verify($home['color']==='#69a68d','Workspace color persists on creation');
req('workspace','PATCH',['color'=>'bad'],$at,status:422);
[$recolored]=req('workspace','PATCH',['color'=>'#de7882'],$at);
verify($recolored['color']==='#de7882','Workspace color can be updated');
[$isolatedColor]=req('workspace',token:$bt);
verify($isolatedColor['workspace']===null,'Workspace color changes stay owner scoped');

req('workspaces','POST',['name'=>'Blair’s studio'],$bt,status:201);
[$afterSetup]=req('workspace',token:$at);verify($afterSetup['workspace']['name']==='Alex’s studio'&&$afterSetup['workspace']['description']==='A place for ideas','Workspace metadata persisted');
req('auth/register','POST',['name'=>'No Match','email'=>'mismatch@example.com','password'=>'test-password-123','confirm_password'=>'different-pass-123'],status:422);
req('auth/register','POST',['email'=>'missing@example.com','password'=>'test-password-123','confirm_password'=>'test-password-123'],status:422);
req('auth/login','POST',['email'=>'a@example.com','password'=>'wrong-password'],status:401);
[$login]=req('auth/login','POST',['name'=>'Alex Example','email'=>'a@example.com','password'=>'test-password-123','confirm_password'=>'test-password-123']);
[$l]=req('lists','POST',['name'=>'My list','description'=>'Hello','color'=>'#9271df','icon'=>'✳'],$at,status:201);
req('lists/'.$l['id'],token:$bt,status:404);req('lists/'.$l['id'],'PATCH',['name'=>'Stolen'],$bt,status:404);
verify($l['name']==='my-list','List names normalize on creation');
req('lists/'.$l['id'],'PATCH',['name'=>'---'],$at,status:422);
[$normalized]=req('lists/'.$l['id'],'PATCH',['name'=>'  Release   PLAN  '],$at);verify($normalized['name']==='release-plan','Whitespace and case normalize on update');
[$second]=req('lists','POST',['name'=>'Another list'],$at,status:201);
[$foreign]=req('lists','POST',['name'=>'Other account'],$bt,status:201);
req('tasks','POST',['list_id'=>$foreign['id'],'title'=>'Stolen'],$at,status:404);
req('projects','POST',['name'=>'Old endpoint'],$at,status:404);
[$allSpaces]=req('workspaces',token:$at);
verify(count($allSpaces)===2,'All owned workspaces are listed');
$workspaceScope=$allSpaces[1]['id'];
[$secondSpace]=req('workspace',token:$at);
verify($secondSpace['lists']===[]&&$secondSpace['tasks']===[],'Second workspace starts empty');
req('lists/'.$l['id'],token:$at,status:404);
req('lists/'.$l['id'],'PATCH',['name'=>'Wrong space'],$at,status:404);
[$secondList]=req('lists','POST',['name'=>'Second only'],$at,status:201);
req('tasks','POST',['list_id'=>$l['id'],'title'=>'Wrong space'],$at,status:404);
$workspaceScope=null;
req('lists/'.$secondList['id'],token:$at,status:404);
[$editedSpace]=req('workspaces/'.$allSpaces[1]['id'],'PATCH',['name'=>'Updated space','description'=>'Updated description','color'=>'#659bd3'],$at);
verify($editedSpace['name']==='Updated space'&&$editedSpace['description']==='Updated description','Workspace metadata editable');
req('workspaces/'.$home['id'],'PATCH',['name'=>'Forbidden'],$bt,status:404);
$workspaceScope=$home['id'];
req('workspace',token:$bt,status:404);
$workspaceScope=null;
req('lists/'.$l['id'],'PATCH',['color'=>'invalid'],$at,status:422);
[$renamed]=req('lists/'.$l['id'],'PATCH',['name'=>'Renamed','color'=>'#123456'],$at);verify($renamed['name']==='renamed'&&$renamed['color']==='#123456','List customization');
foreach(['bud','lightning','triangle','columns','leaf','smartphone','laptop','cog','offset','spline','split','facets','petals','spiral','hourglass','orbit','grid','stack','diamond','flower','spark','waves','rings','tiles','hexagon','asterisk','loop','sun','prism','arcs','cross'] as $icon){
 [$styled]=req('lists/'.$l['id'],'PATCH',['icon'=>$icon],$at);verify($styled['icon']===$icon,'Icon persists: '.$icon);
}
foreach(['#9271df','#9cbd45','#659bd3','#de7882','#cb61b0','#d4ad48','#e5a15f','#69a68d','#59afbc','#8593a6'] as $color){
 [$styled]=req('lists/'.$l['id'],'PATCH',['color'=>$color],$at);verify($styled['color']===$color,'Color persists: '.$color);
}
req('lists/'.$l['id'],'PATCH',['icon'=>'unknown-icon'],$at,status:422);
[$favorite]=req('lists/'.$l['id'],'PATCH',['is_favorite'=>true],$at);verify($favorite['is_favorite']===true,'Favorite persists');
[$favoriteWorkspace]=req('workspace',token:$at);verify($favoriteWorkspace['lists'][0]['is_favorite']===true,'Workspace returns favorites');
req('lists/'.$l['id'],'PATCH',['is_favorite'=>false],$bt,status:404);
req('lists/'.$l['id'],'PATCH',['is_favorite'=>'yes'],$at,status:422);
[$unfavorite]=req('lists/'.$l['id'],'PATCH',['is_favorite'=>false],$at);verify($unfavorite['is_favorite']===false,'Unfavorite persists');
req('tasks','POST',['list_id'=>$l['id'],'title'=>'Invalid old status','status'=>'To do'],$at,status:422);
[$t]=req('tasks','POST',['list_id'=>$l['id'],'title'=>'First step'],$at,status:201);
req('tasks/'.$t['id'],'PATCH',['due_date'=>'2026-02-30'],$at,status:422);
req('tasks/'.$t['id'],'PATCH',['status'=>'Nope'],$at,status:422);
req('tasks/'.$t['id'],'PATCH',['title'=>[]],$at,status:422);
req('tasks/'.$t['id'],'DELETE',token:$bt,status:404);
req('tasks/'.$t['id'],'PATCH',['list_id'=>$foreign['id']],$at,status:404);
[$moved]=req('tasks/'.$t['id'],'PATCH',['list_id'=>$second['id']],$at);verify($moved['list_id']===$second['id'],'Move directly between lists');
verify($t['status']==='Backlog','New tasks default to backlog');
[$edited]=req('tasks/'.$t['id'],'PATCH',['status'=>'Done','priority'=>'High','due_date'=>'2026-12-01'],$at);verify($edited['status']==='Done','Task completion');
[$w]=req('workspace',token:$at);verify(count($w['lists'])===2&&!array_key_exists('projects',$w)&&count($w['tasks'])===1,'Workspace contents');
// Custom ordering persists, remains owner/workspace scoped, and moves a board card atomically.
req('lists/reorder','POST',['ids'=>[$second['id'],$l['id']]],$at,status:204);
[$orderedLists]=req('workspace',token:$at);
verify(array_column($orderedLists['lists'],'id')===[$second['id'],$l['id']],'Custom sidebar order persists');
req('lists/reorder','POST',['ids'=>[$l['id'],$l['id']]],$at,status:422);
req('lists/reorder','POST',['ids'=>[$l['id']]],$at,status:409);
req('lists/reorder','POST',['ids'=>[$foreign['id'],$l['id']]],$at,status:409);
[$extraTask]=req('tasks','POST',['list_id'=>$second['id'],'title'=>'Second ordered task'],$at,status:201);
req('tasks/reorder','POST',['list_id'=>$second['id'],'ids'=>[$extraTask['id'],$t['id']],'moved_id'=>$t['id'],'status'=>'In progress'],$at,status:204);
[$orderedTasks]=req('workspace',token:$at);
verify(array_column($orderedTasks['tasks'],'id')===[$extraTask['id'],$t['id']],'Custom task order persists');
verify($orderedTasks['tasks'][1]['status']==='In progress','Board status and order saved together');
req('tasks/reorder','POST',['list_id'=>$second['id'],'ids'=>[$extraTask['id']],'moved_id'=>$extraTask['id'],'status'=>'Done'],$at,status:409);
[$unchanged]=req('tasks/'.$extraTask['id'],token:$at);verify($unchanged['status']==='Backlog','Rejected reorder does not partially change status');
req('tasks/reorder','POST',['list_id'=>$second['id'],'ids'=>[$extraTask['id'],$t['id']],'moved_id'=>$t['id'],'status'=>'Invalid'],$at,status:422);
req('tasks/reorder','POST',['list_id'=>$second['id'],'ids'=>[$extraTask['id'],$t['id']]],$bt,status:404);
req('tasks/reorder','POST',['list_id'=>$second['id'],'ids'=>['1']],$at,status:422);
// Favorite order has a separate position and does not disturb the normal list order.
req('lists/'.$l['id'],'PATCH',['is_favorite'=>true],$at);
req('lists/'.$second['id'],'PATCH',['is_favorite'=>true],$at);
req('lists/reorder','POST',['ids'=>[$l['id'],$second['id']],'is_favorite'=>true],$at,status:204);
[$independent]=req('workspace',token:$at);
verify(array_column($independent['lists'],'id')===[$second['id'],$l['id']],'Favorite reorder leaves normal positions unchanged');
$favoriteRows=$independent['lists'];usort($favoriteRows,fn($a,$b)=>$a['favorite_position']<=>$b['favorite_position']);
verify(array_column($favoriteRows,'id')===[$l['id'],$second['id']],'Favorite positions persist separately');
req('lists/reorder','POST',['ids'=>[$l['id']],'is_favorite'=>false],$at,status:409);
req('lists/reorder','POST',['ids'=>[$l['id'],$second['id']],'is_favorite'=>'yes'],$at,status:422);
req('lists/'.$l['id'],'PATCH',['is_favorite'=>false],$at);
req('lists/'.$second['id'],'PATCH',['is_favorite'=>false],$at);
req('lists/reorder','POST',['ids'=>[$l['id'],$second['id']],'is_favorite'=>false],$at,status:204);
[$normalSorted]=req('workspace',token:$at);
verify(array_column($normalSorted['lists'],'id')===[$l['id'],$second['id']],'Normal group reorders independently');
verify(array_column($normalSorted['lists'],'favorite_position')===[0,1],'Normal reorder preserves favorite positions');
req('tasks/'.$extraTask['id'],'DELETE',token:$at,status:204);
[$other]=req('workspace',token:$bt);verify(count($other['lists'])===1&&$other['tasks']===[],'Account isolation');
// Typed workspace deletion is owner scoped, atomic, and returns a usable remaining workspace.
[$doomed]=req('workspaces','POST',['name'=>'Disposable workspace'],$at,status:201);
$workspaceScope=$doomed['id'];
[$doomedList]=req('lists','POST',['name'=>'Disposable list'],$at,status:201);
[$doomedTask]=req('tasks','POST',['list_id'=>$doomedList['id'],'title'=>'Disposable task'],$at,status:201);
req('workspaces/'.$doomed['id'],'DELETE',token:null,status:401);
req('workspaces/'.$doomed['id'],'DELETE',[],$at,status:422);
req('workspaces/'.$doomed['id'],'DELETE',['confirmation_name'=>[]],$at,status:422);
req('workspaces/'.$doomed['id'],'DELETE',['confirmation_name'=>'disposable workspace'],$at,status:422);
req('workspaces/'.$doomed['id'],'DELETE',['confirmation_name'=>'Disposable workspace '],$at,status:422);
req('workspaces/'.$doomed['id'],'PATCH',['name'=>'Renamed workspace'],$at);
req('workspaces/'.$doomed['id'],'DELETE',['confirmation_name'=>'Disposable workspace'],$at,status:422);
req('workspaces/'.$doomed['id'],'DELETE',['confirmation_name'=>'Renamed workspace'],$bt,status:404);
[$stillThere]=req('workspace',token:$at);verify(count($stillThere['lists'])===1&&count($stillThere['tasks'])===1,'Rejected confirmations preserve all workspace content');
if($sqlite) {
 $db->get()->exec('CREATE TRIGGER fail_workspace_delete BEFORE DELETE ON workspaces WHEN OLD.id='.$doomed['id']." BEGIN SELECT RAISE(ABORT, 'Test workspace deletion rollback'); END");
 req('workspaces/'.$doomed['id'],'DELETE',['confirmation_name'=>'Renamed workspace'],$at,status:503);
 verify(count($db->rows('SELECT id FROM lists WHERE id=?',[$doomedList['id']]))===1&&count($db->rows('SELECT id FROM tasks WHERE id=?',[$doomedTask['id']]))===1,'Failed workspace delete rolls back list and task deletion');
 $db->get()->exec('DROP TRIGGER fail_workspace_delete');
}
$workspaceScope=$allSpaces[1]['id'];
[$afterDelete]=req('workspaces/'.$doomed['id'],'DELETE',['confirmation_name'=>'Renamed workspace'],$at);
verify($afterDelete['workspace']['id']===$allSpaces[1]['id'],'Deleting another workspace preserves the active workspace');
verify(!in_array($doomed['id'],array_column($afterDelete['workspaces'],'id'),true),'Deleted workspace removed from selector data');
verify($db->rows('SELECT id FROM tasks WHERE id=?',[$doomedTask['id']])===[]&&$db->rows('SELECT id FROM lists WHERE id=?',[$doomedList['id']])===[],'Workspace deletion removes child lists and tasks');
req('workspaces/'.$doomed['id'],'DELETE',['confirmation_name'=>'Renamed workspace'],$at,status:404);
[$afterActiveDelete]=req('workspaces/'.$allSpaces[1]['id'],'DELETE',['confirmation_name'=>'Updated space'],$at);
verify($afterActiveDelete['workspace']['id']===$home['id']&&count($afterActiveDelete['lists'])===2,'Deleting active workspace returns remaining workspace data');
$workspaceScope=null;
[$blairWorkspace]=req('workspace',token:$bt);
[$blairTask]=req('tasks','POST',['list_id'=>$foreign['id'],'title'=>'Last workspace task'],$bt,status:201);
[$afterLastDelete]=req('workspaces/'.$blairWorkspace['workspace']['id'],'DELETE',['confirmation_name'=>$blairWorkspace['workspace']['name']],$bt);
verify($afterLastDelete['workspace']===null&&$afterLastDelete['workspaces']===[]&&$afterLastDelete['lists']===[]&&$afterLastDelete['tasks']===[],'Deleting last workspace returns empty setup context');
verify($afterLastDelete['user']['id']===$blairWorkspace['user']['id'],'Account remains available');
verify($db->rows('SELECT id FROM tasks WHERE id=?',[$blairTask['id']])===[],'Last workspace task is removed');
[$accountAfterDelete]=req('workspace',token:$bt);verify($accountAfterDelete['user']['email']==='b@example.com','Deleting last workspace preserves signed-in account');
[$alexAfterDelete]=req('workspace',token:$at);verify(count($alexAfterDelete['lists'])===2,'Other account workspaces remain intact');
$db->run('UPDATE tokens SET expires_at=? WHERE token_hash=?',[time()-1,hash('sha256',$at)]);req('workspace',token:$at,status:401);
[$rotated,$next]=req('auth/refresh','POST',cookie:$ar);verify($next!==$ar,'Refresh rotation');req('workspace',token:$rotated['access_token']);
req('auth/refresh','POST',cookie:$ar,status:401);req('workspace',token:$rotated['access_token'],status:401);req('auth/refresh','POST',cookie:$next,status:401);
req('auth/logout','POST',cookie:$br,status:204);req('workspace',token:$bt,status:401);
req('lists/'.$l['id'],'DELETE',token:$login['access_token'],status:204);req('lists/'.$second['id'],'DELETE',token:$login['access_token'],status:204);
[$empty]=req('workspace',token:$login['access_token']);verify($empty['lists']===[]&&$empty['tasks']===[],'Cascade deletion');
// Account updates stay authenticated and never expose credential hashes.
req('account','PATCH',['name'=>'No session'],status:401);
req('account','PATCH',['name'=>'   '],$login['access_token'],status:422);
req('account','PATCH',['avatar'=>'data:image/svg+xml;base64,PHN2Zy8+'],$login['access_token'],status:422);
req('account','PATCH',['avatar'=>'data:image/png;base64,bm90LWFuLWltYWdl'],$login['access_token'],status:422);
req('account','PATCH',['avatar'=>str_repeat('a',48001)],$login['access_token'],status:422);
$avatar='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
[$profile]=req('account','PATCH',['name'=>'Alex Updated','avatar'=>$avatar],$login['access_token']);
verify($profile['name']==='Alex Updated'&&$profile['avatar']===$avatar&&!isset($profile['password_hash']),'Profile response contains saved fields only');
[$profileWorkspace]=req('workspace',token:$login['access_token']);
verify($profileWorkspace['user']['name']==='Alex Updated'&&$profileWorkspace['user']['avatar']===$avatar,'Profile persists across workspace loads');
[$removedAvatar]=req('account','PATCH',['avatar'=>null],$login['access_token']);
verify($removedAvatar['avatar']===null&&$removedAvatar['name']==='Alex Updated','Removing avatar preserves profile name');
req('account/password','POST',['current_password'=>'wrong','password'=>'new-test-password-456','confirm_password'=>'new-test-password-456'],$login['access_token'],status:422);
req('account/password','POST',['current_password'=>'test-password-123','password'=>'short','confirm_password'=>'short'],$login['access_token'],status:422);
req('account/password','POST',['current_password'=>'test-password-123','password'=>'new-test-password-456','confirm_password'=>'different'],$login['access_token'],status:422);
[$otherSession,$otherRefresh]=req('auth/login','POST',['email'=>'a@example.com','password'=>'test-password-123']);
req('account/password','POST',['current_password'=>'test-password-123','password'=>'new-test-password-456','confirm_password'=>'new-test-password-456'],$login['access_token'],status:204);
req('workspace',token:$login['access_token']);
req('workspace',token:$otherSession['access_token'],status:401);
req('auth/refresh','POST',cookie:$otherRefresh,status:401);
req('auth/login','POST',['email'=>'a@example.com','password'=>'test-password-123'],status:401);
req('auth/login','POST',['email'=>'a@example.com','password'=>'new-test-password-456']);
$clientBucket=$db->rows('SELECT bucket FROM auth_attempts ORDER BY resets_at DESC LIMIT 1')[0]['bucket'];$db->run('DELETE FROM auth_attempts');$db->run('INSERT INTO auth_attempts(bucket,attempts,resets_at) VALUES(?,?,?)',[$clientBucket,20,time()+900]);req('auth/login','POST',['name'=>'Alex Example','email'=>'a@example.com','password'=>'test-password-123','confirm_password'=>'test-password-123'],status:429);
// Password hash compatibility in both directions across the language migration.
$db->run('DELETE FROM auth_attempts');
$stored=$db->rows('SELECT password_hash FROM users WHERE email=?',['a@example.com'])[0]['password_hash'];
verify(password_verify('new-test-password-456',$stored),'PHP verifies Go Argon2id hash');
$db->run('UPDATE users SET password_hash=? WHERE email=?',[password_hash('php-legacy-password-123',PASSWORD_ARGON2ID),'a@example.com']);
req('auth/login','POST',['email'=>'a@example.com','password'=>'php-legacy-password-123']);
echo "PASS: $checks API integration assertions (".($sqlite?'PostgreSQL':'PostgreSQL').").\n";
