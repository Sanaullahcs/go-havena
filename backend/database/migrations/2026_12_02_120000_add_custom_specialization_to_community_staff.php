<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('community_staff') && ! Schema::hasColumn('community_staff', 'custom_specialization')) {
            Schema::table('community_staff', function (Blueprint $table) {
                $table->string('custom_specialization', 80)->nullable()->after('specializations');
            });
        }
    }

    public function down(): void
    {
        // Keep the nullable custom_specialization column; this migration is additive only.
    }
};
