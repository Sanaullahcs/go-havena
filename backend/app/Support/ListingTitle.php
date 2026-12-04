<?php

namespace App\Support;

/**
 * Marketplace listing title quality checks — keep in sync with
 * apps/mobile/utils/form-validation.js and
 * frontend/src/lib/admin/listing-form-validation.ts.
 */
class ListingTitle
{
    public const MIN_LENGTH = 3;

    public const MAX_LENGTH = 200;

    public const MIN_LENGTH_MESSAGE = 'Title must contain at least 3 characters.';

    public const MEANINGFUL_MESSAGE = 'Please enter a valid and meaningful listing title.';

    /**
     * Punctuation commonly used in product/service names.
     *
     * @var list<string>
     */
    private const ALLOWED_PUNCT = [
        "'", '"', '‘', '’', '“', '”', '.', ',', '(', ')', '/', '\\', '-', '&', '+', ':', '#', '°', '%', '×',
    ];

    public static function trimmedLength(?string $value): int
    {
        return mb_strlen(trim((string) $value));
    }

    public static function meetsMinimumLength(?string $value): bool
    {
        return self::trimmedLength($value) >= self::MIN_LENGTH;
    }

    public static function isMeaningful(?string $value): bool
    {
        $title = trim((string) $value);
        if ($title === '') {
            return false;
        }

        $allowed = array_fill_keys(self::ALLOWED_PUNCT, true);
        $letters = 0;
        $digits = 0;
        $noise = 0;
        $total = 0;

        $chars = preg_split('//u', $title, -1, PREG_SPLIT_NO_EMPTY) ?: [];
        foreach ($chars as $ch) {
            if (preg_match('/^\s$/u', $ch) === 1) {
                continue;
            }

            $total++;

            if (preg_match('/^\p{L}$/u', $ch) === 1) {
                $letters++;
            } elseif (preg_match('/^\p{N}$/u', $ch) === 1) {
                $digits++;
            } elseif (! isset($allowed[$ch])) {
                $noise++;
            }
        }

        if ($total === 0 || $letters < 1) {
            return false;
        }

        $alnum = $letters + $digits;
        if (($alnum / $total) < 0.5) {
            return false;
        }

        if ($noise > $letters) {
            return false;
        }

        return true;
    }
}
