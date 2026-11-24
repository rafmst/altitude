<?php
namespace App\Service;
final class Database
{
    private ?\PDO $connection = null;
    public function get(): \PDO
    {
        return $this->connection ??= new \PDO(getenv('DB_DSN') ?: $_SERVER['DB_DSN'] ?? 'mysql:host=db;port=3306;dbname=height;charset=utf8mb4', getenv('DB_USER') ?: $_SERVER['DB_USER'] ?? 'height', getenv('DB_PASSWORD') !== false ? getenv('DB_PASSWORD') : $_SERVER['DB_PASSWORD'] ?? '', [\PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION, \PDO::ATTR_DEFAULT_FETCH_MODE => \PDO::FETCH_ASSOC, \PDO::ATTR_EMULATE_PREPARES => false]);
    }
    public function rows(string $sql, array $params = []): array { $s=$this->get()->prepare($sql); $s->execute($params); return $s->fetchAll(); }
    public function run(string $sql, array $params = []): int { $s=$this->get()->prepare($sql); $s->execute($params); return $s->rowCount(); }
}
