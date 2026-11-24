<?php
namespace App\Service;
final class ListName
{
    public static function normalize(string $name): string
    {
        return trim(preg_replace('/[\s\-]+/u','-',mb_strtolower(trim($name))),'-');
    }
}
