<?php
namespace App\Controller;
use App\Service\Database;
use Symfony\Component\HttpFoundation\{Request,JsonResponse,Cookie};
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\Routing\Attribute\Route;

final class ApiController
{
    private ?int $workspaceId = null;
    public function __construct(private Database $db) {}
    #[Route('/api/{path}', name: 'api', requirements: ['path'=>'.*'], methods: ['GET','POST','PATCH','DELETE','OPTIONS'])]
    public function handle(Request $request, string $path): JsonResponse
    {
        $origin = $request->headers->get('Origin');
        $allowed = array_filter(explode(',', $_SERVER['ALLOWED_ORIGINS'] ?? 'http://localhost:5173,http://127.0.0.1:5173,http://tauri.localhost,tauri://localhost'));
        if ($origin && !in_array($origin, $allowed, true)) return new JsonResponse(['error'=>'Origin not allowed.'],403);
        try {
            if ($request->isMethod('OPTIONS')) $response = new JsonResponse(null,204);
            else $response = $this->dispatch($request, trim($path,'/'));
        } catch (HttpException $e) { $response=new JsonResponse(['error'=>$e->getMessage()],$e->getStatusCode()); }
        catch (\JsonException $e) { $response=new JsonResponse(['error'=>'Invalid JSON body.'],400); }
        catch (\PDOException $e) { error_log($e->getMessage()); $response=new JsonResponse(['error'=>'The database is unavailable or the operation could not be completed.'],503); }
        $response->headers->set('Cache-Control','no-store');
        $response->headers->set('X-Content-Type-Options','nosniff');
        if ($origin) {
            $response->headers->set('Access-Control-Allow-Origin',$origin);
            $response->headers->set('Access-Control-Allow-Credentials','true');
            $response->headers->set('Access-Control-Allow-Headers','Authorization, Content-Type');
            $response->headers->set('Access-Control-Allow-Methods','GET, POST, PATCH, DELETE, OPTIONS');
            $response->headers->set('Vary','Origin');
        }
        return $response;
    }
    private function dispatch(Request $r, string $path): JsonResponse
    {
        $method=$r->getMethod();
        if ($method==='GET' && $path==='health') return new JsonResponse(['status'=>'ok']);
        $body=[];
        if (in_array($method,['POST','PATCH','DELETE'],true) && $r->getContent()!=='') {
            if (strlen($r->getContent())>65536) $this->fail(413,'Request too large.');
            $body=json_decode($r->getContent(),true,32,JSON_THROW_ON_ERROR);
            if (!is_array($body) || array_is_list($body) && $body!==[]) $this->fail(400,'Expected a JSON object.');
        }
        if (str_starts_with($path,'auth/')) return $this->auth($r,$path,$body);
        $user=$this->user($r);
        if ($path==='account' && $method==='PATCH') {
            $current=$this->db->rows('SELECT id,name,email,avatar FROM users WHERE id=?',[$user])[0];
            $name=array_key_exists('name',$body)?$this->text($body,'name',120):$current['name'];
            $avatar=$body['avatar']??null;
            if(!array_key_exists('avatar',$body))$avatar=$current['avatar'];
            if($avatar!==null) {
                if(!is_string($avatar)||strlen($avatar)>48000||!preg_match('#^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$#',$avatar,$match))$this->fail(422,'Choose a valid PNG, JPEG or WebP avatar.');
                $bytes=base64_decode($match[2],true);
                $info=$bytes===false?false:@getimagesizefromstring($bytes);
                if(!$info||$info[0]>256||$info[1]>256||$info['mime']!=='image/'.$match[1])$this->fail(422,'Avatar must be a valid image up to 256 × 256 pixels.');
            }
            $this->db->run('UPDATE users SET name=?,avatar=? WHERE id=?',[$name,$avatar,$user]);
            return new JsonResponse(['id'=>$user,'name'=>$name,'email'=>$current['email'],'avatar'=>$avatar]);
        }
        if ($path==='account/password' && $method==='POST') {
            $this->throttle($r);
            $current=$body['current_password']??'';$password=$body['password']??'';$confirmation=$body['confirm_password']??'';
            if(!is_string($current)||strlen($current)>128||!is_string($password)||strlen($password)<12||strlen($password)>128)$this->fail(422,'Use a password of 12–128 characters.');
            if(!is_string($confirmation)||!hash_equals($password,$confirmation))$this->fail(422,'Passwords do not match.');
            $row=$this->db->rows('SELECT password_hash FROM users WHERE id=?',[$user])[0];
            if(!password_verify($current,$row['password_hash']))$this->fail(422,'Current password is incorrect.');
            if(hash_equals($current,$password))$this->fail(422,'Choose a different new password.');
            $header=$r->headers->get('Authorization','');
            $family=$this->db->rows("SELECT family FROM tokens WHERE token_hash=? AND user_id=?",[hash('sha256',substr($header,7)),$user])[0]['family'];
            $db=$this->db->get();$db->beginTransaction();
            try {
                $this->db->run('UPDATE users SET password_hash=? WHERE id=?',[password_hash($password,PASSWORD_ARGON2ID),$user]);
                $this->db->run('DELETE FROM tokens WHERE user_id=? AND family<>?',[$user,$family]);
                $db->commit();
            } catch (\Throwable $error) { $db->rollBack();throw $error; }
            return new JsonResponse(null,204);
        }
        $workspaces=$this->db->rows('SELECT id,name,description,color FROM workspaces WHERE user_id=? ORDER BY id',[$user]);
        if($path==='workspaces' && $method==='GET')return new JsonResponse($workspaces);
        if ($path==='workspaces' && $method==='POST') {
            $name=$this->text($body,'name',120);$description=$this->text($body,'description',2000,false);
            $color=$body['color']??'#9271df';
            if(!is_string($color)||!preg_match('/^#[a-fA-F0-9]{6}$/',$color))$this->fail(422,'Invalid workspace color.');
            $this->db->run('INSERT INTO workspaces(user_id,name,description,color) VALUES(?,?,?,?)',[$user,$name,$description,$color]);
            $id=(int)$this->db->get()->lastInsertId();
            return new JsonResponse(['id'=>$id,'name'=>$name,'description'=>$description,'color'=>$color],201);
        }
        if ($method==='DELETE' && preg_match('#^workspaces/([1-9][0-9]*)$#',$path,$match)) {
            $id=(int)$match[1];$db=$this->db->get();$db->beginTransaction();
            try {
                $lock=$db->getAttribute(\PDO::ATTR_DRIVER_NAME)==='mysql'?' FOR UPDATE':'';
                $current=$this->db->rows('SELECT id,name FROM workspaces WHERE id=? AND user_id=?'.$lock,[$id,$user])[0]??null;
                if(!$current)$this->fail(404,'Workspace not found.');
                $confirmation=$body['confirmation_name']??null;
                if(!is_string($confirmation)||!hash_equals($current['name'],$confirmation))$this->fail(422,'Type the workspace name exactly to confirm deletion.');
                // Older MySQL schemas do not enforce the inline workspace reference on lists.
                // Delete lists explicitly; their task foreign key cascades within this transaction.
                $this->db->run('DELETE FROM lists WHERE workspace_id=? AND user_id=?',[$id,$user]);
                $this->db->run('DELETE FROM workspaces WHERE id=? AND user_id=?',[$id,$user]);
                $remaining=$this->db->rows('SELECT id,name,description,color FROM workspaces WHERE user_id=? ORDER BY id',[$user]);
                $next=$remaining[0]??null;
                foreach($remaining as $candidate)if((string)$candidate['id']===$r->query->get('workspace_id'))$next=$candidate;
                $response=$this->workspaceResponse($user,$remaining,$next);
                $db->commit();
                return $response;
            } catch (\Throwable $error) { $db->rollBack();throw $error; }
        }
        $requested=$r->query->get('workspace_id');
        $workspace=$workspaces[0]??null;
        if($requested!==null) {
            if(!ctype_digit((string)$requested))$this->fail(422,'Invalid workspace.');
            $workspace=null;
            foreach($workspaces as $candidate)if((int)$candidate['id']===(int)$requested)$workspace=$candidate;
            if(!$workspace)$this->fail(404,'Workspace not found.');
        }
        $this->workspaceId=$workspace?(int)$workspace['id']:null;
        if (($path==='workspace' || preg_match('#^workspaces/([1-9][0-9]*)$#',$path,$wm)) && $method==='PATCH') {
            $id=isset($wm[1])?(int)$wm[1]:$this->workspaceId;
            $current=$this->db->rows('SELECT id,name,description,color FROM workspaces WHERE id=? AND user_id=?',[$id,$user])[0]??null;
            if(!$current)$this->fail(404,'Workspace not found.');
            $values=array_merge($current,$body);
            $name=$this->text($values,'name',120);$description=$this->text($values,'description',2000,false);$color=$values['color'];
            if(!is_string($color)||!preg_match('/^#[a-fA-F0-9]{6}$/',$color))$this->fail(422,'Invalid workspace color.');
            $this->db->run('UPDATE workspaces SET name=?,description=?,color=? WHERE id=? AND user_id=?',[$name,$description,$color,$id,$user]);
            return new JsonResponse(['id'=>$id,'name'=>$name,'description'=>$description,'color'=>$color]);
        }
        if ($path==='workspace' && $method==='GET') return $this->workspaceResponse($user,$workspaces,$workspace);
        if(!$workspace)$this->fail(409,'Create a workspace first.');
        if ($method==='POST' && in_array($path,['lists/reorder','tasks/reorder'],true)) return $this->reorder($path,$body,$user);
        if (!preg_match('#^(lists|tasks)(?:/([1-9][0-9]*))?$#',$path,$match)) $this->fail(404,'Not found.');
        $kind=$match[1];$id=isset($match[2])?(int)$match[2]:null;
        $table=$kind;
        $current=$id?$this->owned($kind,$id,$user):null;
        if ($id && $method==='GET') return new JsonResponse($current);
        if ($id && $method==='DELETE') { $this->db->run("DELETE FROM $table WHERE id=?",[$id]); return new JsonResponse(null,204); }
        if (!($method==='POST' && !$id) && !($method==='PATCH' && $id)) $this->fail(405,'Method not allowed.');
        $v=array_merge($current??[],$body);
        if ($kind==='lists') {
            $values=['name'=>\App\Service\ListName::normalize($this->text($v,'name',120)),'description'=>$this->text($v,'description',2000,false),'color'=>$v['color']??'#9271df','icon'=>$v['icon']??'orbit'];
            if (!is_string($values['color']) || !preg_match('/^#[a-fA-F0-9]{6}$/',$values['color'])) $this->fail(422,'Invalid list color.');
            if (!in_array($values['icon'],['bud','lightning','triangle','columns','leaf','smartphone','laptop','cog','offset','spline','split','facets','petals','spiral','hourglass','orbit','grid','stack','diamond','flower','spark','waves','rings','tiles','hexagon','asterisk','loop','sun','prism','arcs','cross','✳','◈','❋','◉','✦','☀','♡','⚑'],true)) $this->fail(422,'Invalid list symbol.');
            if($values['name']==='')$this->fail(422,'Invalid name.');
            $favorite=$v['is_favorite']??false;
            if(!is_bool($favorite))$this->fail(422,'Invalid favorite value.');
            $values['is_favorite']=(int)$favorite;
            if (!$id) { $values['user_id']=$user; $values['workspace_id']=$this->workspaceId; }
        } else {
            $parent=$this->integer($v,'list_id');$this->owned('lists',$parent,$user);
            $status=$v['status']??'Backlog';$priority=$v['priority']??'None';$due=$v['due_date']??null;
            if (!in_array($status,['Backlog','In progress','Done'],true) || !in_array($priority,['None','Low','Medium','High'],true)) $this->fail(422,'Invalid task status or priority.');
            if ($due!==null && (!is_string($due) || !preg_match('/^\d{4}-\d{2}-\d{2}$/',$due) || !($date=\DateTimeImmutable::createFromFormat('!Y-m-d',$due)) || $date->format('Y-m-d')!==$due)) $this->fail(422,'Invalid due date.');
            $values=['list_id'=>$parent,'title'=>$this->text($v,'title',240),'description'=>$this->text($v,'description',10000,false),'status'=>$status,'priority'=>$priority,'due_date'=>$due];
        }
        if (!$id) {
            $scope=$kind==='lists'?'workspace_id':'list_id';
            $parentId=$kind==='lists'?$this->workspaceId:$parent;
            $values['position']=(int)$this->db->rows("SELECT COALESCE(MAX(position),0)+1 AS next_position FROM $table WHERE $scope=?",[$parentId])[0]['next_position'];
        }
        if (!$id && $kind==='lists') $values['favorite_position']=(int)$this->db->rows('SELECT COALESCE(MAX(favorite_position),0)+1 AS next_position FROM lists WHERE workspace_id=?',[$this->workspaceId])[0]['next_position'];
        if ($id) $this->db->run("UPDATE $table SET ".implode(',',array_map(fn($k)=>"$k=?",array_keys($values))).' WHERE id=?',[...array_values($values),$id]);
        else { $this->db->run("INSERT INTO $table (".implode(',',array_keys($values)).') VALUES ('.implode(',',array_fill(0,count($values),'?')).')',array_values($values));$id=(int)$this->db->get()->lastInsertId(); }
        return new JsonResponse($this->owned($kind,$id,$user),$method==='POST'?201:200);
    }
    private function workspaceResponse(int $user,array $workspaces,?array $workspace): JsonResponse
    {
        return new JsonResponse([
            'user'=>$this->db->rows('SELECT id,name,email,avatar FROM users WHERE id=?',[$user])[0],
            'workspace'=>$workspace,'workspaces'=>$workspaces,
            'lists'=>array_map(fn($l)=>array_replace($l,['is_favorite'=>(bool)$l['is_favorite']]),$this->db->rows('SELECT id,name,description,color,icon,is_favorite,position,favorite_position FROM lists WHERE user_id=? AND workspace_id=? ORDER BY position,id',[$user,$workspace['id']??null])),
            'tasks'=>$this->db->rows('SELECT t.* FROM tasks t JOIN lists l ON l.id=t.list_id WHERE l.user_id=? AND l.workspace_id=? ORDER BY t.position,t.id',[$user,$workspace['id']??null]),
        ]);
    }
    /** Validate the entire scope before committing positions and an optional board move together. */
    private function reorder(string $path,array $body,int $user): JsonResponse
    {
        $table=$path==='lists/reorder'?'lists':'tasks';
        $ids=$body['ids']??null;
        if(!is_array($ids)||!array_is_list($ids)||count($ids)>10000)$this->fail(422,'Provide unique ordered IDs.');
        foreach($ids as $id)if(!is_int($id)||$id<1)$this->fail(422,'Invalid ordered ID.');
        if(count(array_unique($ids))!==count($ids))$this->fail(422,'Provide unique ordered IDs.');
        $parent=$table==='tasks'?$this->integer($body,'list_id'):$this->workspaceId;
        if($table==='tasks')$this->owned('lists',$parent,$user);
        $status=$body['status']??null;$moved=$body['moved_id']??null;
        if($status!==null && ($table!=='tasks'||!in_array($status,['Backlog','In progress','Done'],true)||!is_int($moved)||!in_array($moved,$ids,true)))$this->fail(422,'Invalid board move.');
        $favorite=$body['is_favorite']??null;
        if($favorite!==null && ($table!=='lists'||!is_bool($favorite)))$this->fail(422,'Invalid list ordering group.');
        $column=$favorite===true?'favorite_position':'position';
        $db=$this->db->get();$db->beginTransaction();
        try {
            $lock=$db->getAttribute(\PDO::ATTR_DRIVER_NAME)==='mysql'?' FOR UPDATE':'';
            $rows=$table==='tasks'
                ?$this->db->rows('SELECT id FROM tasks WHERE list_id=?'.$lock,[$parent])
                :$this->db->rows('SELECT id FROM lists WHERE workspace_id=? AND user_id=?'.($favorite===null?'':' AND is_favorite=?').$lock,[$parent,$user,...($favorite===null?[]:[(int)$favorite])]);
            $expected=array_map(fn($row)=>(int)$row['id'],$rows);$provided=$ids;
            sort($expected);sort($provided);
            if($expected!==$provided)$this->fail(409,'The items changed. Refresh and try again.');
            foreach($ids as $position=>$id)$this->db->run("UPDATE $table SET $column=? WHERE id=?",[$position,$id]);
            if($status!==null)$this->db->run('UPDATE tasks SET status=? WHERE id=?',[$status,$moved]);
            $db->commit();
        } catch (\Throwable $error) { $db->rollBack();throw $error; }
        return new JsonResponse(null,204);
    }
    private function auth(Request $r,string $path,array $v): JsonResponse
    {
        if (!$r->isMethod('POST')) $this->fail(405,'Method not allowed.');
        if ($path==='auth/register' || $path==='auth/login') {
            $this->throttle($r);
            $email=strtolower($this->text($v,'email',254));$password=$v['password']??'';
            if (!filter_var($email,FILTER_VALIDATE_EMAIL) || !is_string($password) || strlen($password)<12 || strlen($password)>128) $this->fail(422,'Enter a valid email and a password of 12–128 characters.');
            if ($path==='auth/register') {
                $name=$this->text($v,'name',120);
                if(!isset($v['confirm_password'])||!is_string($v['confirm_password'])||!hash_equals($password,$v['confirm_password']))$this->fail(422,'Passwords do not match.');
                if ($this->db->rows('SELECT id FROM users WHERE email=?',[$email])) $this->fail(409,'Unable to create account with this email.');
                $this->db->run('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)',[$name,$email,password_hash($password,PASSWORD_ARGON2ID)]);
                $user=(int)$this->db->get()->lastInsertId();
            } else {
                $row=$this->db->rows('SELECT * FROM users WHERE email=?',[$email])[0]??null;
                // Always verify a hash to avoid a fast path for unknown addresses.
                if (!password_verify($password,$row['password_hash']??'$2y$12$jMvl.c6xt8IaFICxA7sZ9udmUemQETgJ3kSGwl0NVTw1ESGa6T9.C') || !$row) $this->fail(401,'Invalid email or password.');
                $user=(int)$row['id'];
            }
            return $this->issue($user,bin2hex(random_bytes(24)));
        }
        $raw=$r->cookies->get('height_refresh','');
        $hash=hash('sha256',is_string($raw)?$raw:'');
        if ($path==='auth/logout') {
            $row=$this->db->rows("SELECT family FROM tokens WHERE token_hash=? AND kind='refresh'",[$hash])[0]??null;
            if($row)$this->db->run('DELETE FROM tokens WHERE family=?',[$row['family']]);
            $response=new JsonResponse(null,204);$response->headers->setCookie($this->cookie('',1));return $response;
        }
        if ($path!=='auth/refresh') $this->fail(404,'Not found.');
        $this->db->get()->beginTransaction();
        try {
            $row=$this->db->rows("SELECT * FROM tokens WHERE token_hash=? AND kind='refresh'",[$hash])[0]??null;
            if (!$row || (int)$row['expires_at']<time()) { $this->db->get()->commit();$this->fail(401,'Session expired. Please sign in.'); }
            if ($row['used_at']!==null) { $this->db->run('DELETE FROM tokens WHERE family=?',[$row['family']]);$this->db->get()->commit();$this->fail(401,'Session revoked. Please sign in.'); }
            if ($this->db->run('UPDATE tokens SET used_at=? WHERE token_hash=? AND used_at IS NULL',[time(),$hash])!==1) { $this->db->run('DELETE FROM tokens WHERE family=?',[$row['family']]);$this->db->get()->commit();$this->fail(401,'Session revoked. Please sign in.'); }
            $response=$this->issue((int)$row['user_id'],$row['family']);$this->db->get()->commit();return $response;
        } catch (\Throwable $e) {if($this->db->get()->inTransaction())$this->db->get()->rollBack();throw $e;}
    }
    private function issue(int $user,string $family): JsonResponse
    {
        $access=bin2hex(random_bytes(32));$refresh=bin2hex(random_bytes(48));
        foreach ([[$access,'access',900],[$refresh,'refresh',2592000]] as [$raw,$kind,$ttl]) $this->db->run('INSERT INTO tokens(token_hash,user_id,kind,family,expires_at) VALUES(?,?,?,?,?)',[hash('sha256',$raw),$user,$kind,$family,time()+$ttl]);
        $response=new JsonResponse(['access_token'=>$access,'expires_in'=>900]);$response->headers->setCookie($this->cookie($refresh,time()+2592000));return $response;
    }
    private function cookie(string $value,int $expires): Cookie
    {
        return Cookie::create('height_refresh')->withValue($value)->withExpires($expires)->withPath('/api/auth')->withSecure(($_SERVER['COOKIE_SECURE']??'1')!=='0')->withHttpOnly(true)->withSameSite('strict');
    }
    private function user(Request $r): int
    {
        $header=$r->headers->get('Authorization','');
        if (!preg_match('/^Bearer ([a-f0-9]{64})$/',$header,$m)) $this->fail(401,'Please sign in.');
        $row=$this->db->rows("SELECT user_id FROM tokens WHERE token_hash=? AND kind='access' AND expires_at>?",[hash('sha256',$m[1]),time()])[0]??null;
        if (!$row) $this->fail(401,'Session expired.');return (int)$row['user_id'];
    }
    private function owned(string $kind,int $id,int $user): array
    {
        $sql=match($kind){'lists'=>'SELECT l.* FROM lists l WHERE l.id=? AND l.user_id=? AND l.workspace_id=?','tasks'=>'SELECT t.* FROM tasks t JOIN lists l ON l.id=t.list_id WHERE t.id=? AND l.user_id=? AND l.workspace_id=?'};
        $row=$this->db->rows($sql,[$id,$user,$this->workspaceId])[0]??null;if(!$row)$this->fail(404,'Not found.');if($kind==='lists')$row['is_favorite']=(bool)$row['is_favorite'];return $row;
    }
    private function text(array $v,string $key,int $max,bool $required=true): string
    {
        $s=$v[$key]??'';if(!is_string($s)||mb_strlen($s)>$max||($required&&trim($s)===''))$this->fail(422,"Invalid $key.");return $required?trim($s):$s;
    }
    private function integer(array $v,string $key): int
    {
        if (!isset($v[$key])||!is_int($v[$key])||$v[$key]<1)$this->fail(422,"Invalid $key.");return $v[$key];
    }
    private function throttle(Request $r): void
    {
        $bucket=hash('sha256',$r->getClientIp()??'unknown');$now=time();
        // Fixed windows; the conditional increment is atomic in MySQL and SQLite.
        $this->db->run('DELETE FROM auth_attempts WHERE resets_at<?',[$now]);
        try{$this->db->run('INSERT INTO auth_attempts(bucket,attempts,resets_at) VALUES(?,0,?)',[$bucket,$now+900]);}catch(\PDOException $e){if(!in_array((string)$e->getCode(),['23000','23505'],true))throw $e;}
        if($this->db->run('UPDATE auth_attempts SET attempts=attempts+1 WHERE bucket=? AND attempts<20',[$bucket])!==1)$this->fail(429,'Too many attempts. Try again in 15 minutes.');
    }
    private function fail(int $status,string $message): never { throw new HttpException($status,$message); }
}
