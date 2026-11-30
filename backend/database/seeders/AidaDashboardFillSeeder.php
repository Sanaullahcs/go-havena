<?php

namespace Database\Seeders;

use App\Models\CommunityMembership;
use App\Models\InviteCode;
use App\Models\Profile;
use App\Models\User;
use App\Services\UnitAssignmentService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Fills AIDA Muscat dashboard cards with realistic coastal-community activity.
 * Idempotent. Does not wipe existing residents, bookings, or requests.
 *
 * php artisan db:seed --class=Database\\Seeders\\AidaDashboardFillSeeder --force
 */
class AidaDashboardFillSeeder extends Seeder
{
    private int $cid = 0;

    private int $adminId = 0;

    /** @var array<string, int> */
    private array $userIds = [];

    public function run(): void
    {
        $this->cid = (int) (DB::table('invite_codes')->where('code', AidaMuscatCommunitySeeder::INVITE_CODE)->value('community_id')
            ?: DB::table('communities')->where('name', 'AIDA Muscat')->value('id'));

        if ($this->cid === 0) {
            $this->command?->error('AIDA Muscat community not found.');

            return;
        }

        $this->adminId = (int) (DB::table('users')->where('email', AidaMuscatCommunitySeeder::ADMIN_EMAIL)->value('id') ?: 0);
        if ($this->adminId === 0) {
            $this->command?->error('AIDA admin not found.');

            return;
        }

        $this->seedHouseholds();
        $this->seedInvitations();
        $this->seedBookings();
        $this->seedServiceRequests();
        $this->seedActivity();

        $this->command?->info('AIDA dashboard fill complete for community #'.$this->cid);
    }

    private function seedHouseholds(): void
    {
        $households = [
            ['layla.alrashdi.aida@havena.app', 'Layla Al Rashdi', '+96892112001', 'TGE-001', 'The Great Escape', '2026-06-08 09:20:00', 'Moved from Qurum so the children can walk to the clubhouse. Mornings on the coastal path.'],
            ['yusuf.albusaidi.aida@havena.app', 'Yusuf Al Busaidi', '+96892112002', 'FV-004', 'Fairway Villas', '2026-06-22 11:05:00', 'Fairway Villas. Weekend tee times and the long way home past the seventh green.'],
            ['noor.alhinai.aida@havena.app', 'Noor Al Hinai', '+96892112003', 'SH-002', 'Sunrise Haven', '2026-07-04 08:40:00', 'Sunrise Haven. Early swims before the office, Friday brunch at the clubhouse.'],
            ['tariq.allawati.aida@havena.app', 'Tariq Al Lawati', '+96892112004', 'TGV-005', 'Trump Golf Villas', '2026-07-16 16:15:00', 'Golf villas. Keeps a set of irons in the boot for twilight rounds.'],
            ['amal.alzadjali.aida@havena.app', 'Amal Al Zadjali', '+96892112005', 'TCV-003', 'Trump Cliff Villas', '2026-07-28 10:10:00', 'Cliff villa. Works from the study overlooking Yenkit and books the spa on Thursdays.'],
            ['hassan.alkindi.aida@havena.app', 'Hassan Al Kindi', '+96892112006', 'CIV-006', 'Coastal Investment Villas', '2026-08-05 13:25:00', 'Investment villa, here most weeks. Uses the gym before sunrise.'],
            ['maryam.alsiyabi.aida@havena.app', 'Maryam Al Siyabi', '+96892112007', 'AOV-007', 'Azure Oceanfront Villas', '2026-08-12 09:50:00', 'Azure oceanfront. Family of four, padel and the kids’ play area after school.'],
            ['omar.almandhari.aida@havena.app', 'Omar Al Mandhari', '+96892112008', 'MR-1001', 'Marriott Residences', '2026-08-19 18:05:00', 'Marriott Residences. Travels during the week, books the lounge when he is back.'],
            ['huda.alfarsi.aida@havena.app', 'Huda Al Farsi', '+96892112009', 'TGE-008', 'The Great Escape', '2026-08-27 07:55:00', 'Yoga at 6:30 and a slow coffee on the lawn. Prefers the north gate after maghrib.'],
            ['karim.albalushi.aida@havena.app', 'Karim Al Balushi', '+96892112010', 'FV-018', 'Fairway Villas', '2026-09-06 12:30:00', 'Fairway Villas. Landscape lighting on the terrace is his weekend project.'],
            ['sara.alharthy.aida@havena.app', 'Sara Al Harthy', '+96892112011', 'SH-014', 'Sunrise Haven', '2026-09-18 15:40:00', 'Sunrise Haven. Books the pool for the children on Fridays and the spa once a month.'],
            ['ibrahim.almaamari.aida@havena.app', 'Ibrahim Al Maamari', '+96892112012', 'TGV-012', 'Trump Golf Villas', '2026-09-29 08:15:00', 'Saturday four-ball and the clubhouse grill. Quiet the rest of the week.'],
            ['fatima.alriyami.aida@havena.app', 'Fatima Al Riyami', '+96892112013', 'TCV-009', 'Trump Cliff Villas', '2026-10-05 10:45:00', 'Cliff side. Hosts small dinners in the event lounge when family is in from Nizwa.'],
            ['daniel.whitmore.aida@havena.app', 'Daniel Whitmore', '+96892112014', 'CIV-013', 'Coastal Investment Villas', '2026-10-14 17:20:00', 'British, here with PDO. Cycles the wadi-edge trail before heat builds.'],
            ['priya.menon.aida@havena.app', 'Priya Menon', '+96892112015', 'MR-1204', 'Marriott Residences', '2026-10-21 09:05:00', 'Marriott Residences. Uses the gym at lunch and the infinity pool after 5.'],
            ['ahmed.alshukaili.aida@havena.app', 'Ahmed Al Shukaili', '+96892112016', 'TGE2-003', 'The Great Escape 2', '2026-10-28 11:50:00', 'Great Escape 2. Contractor access for the extension, otherwise a quiet household.'],
            ['elena.costa.aida@havena.app', 'Elena Costa', '+96892112017', 'FV-024', 'Fairway Villas', '2026-11-04 14:10:00', 'Fairway Villas. Photography walks along the coastal path most evenings.'],
            ['majid.almoosawi.aida@havena.app', 'Majid Al Moosawi', '+96892112018', 'SH-020', 'Sunrise Haven', '2026-11-11 08:25:00', 'Sunrise Haven. Kids in the play area after school, family swim on Thursday.'],
            ['aisha.alabri.aida@havena.app', 'Aisha Al Abri', '+96892112019', 'AOV-023', 'Azure Oceanfront Villas', '2026-11-18 16:35:00', 'Azure. Books wellness on Tuesdays and the lounge for the book club.'],
            ['james.harrington.aida@havena.app', 'James Harrington', '+96892112020', 'MR-1508', 'Marriott Residences', '2026-11-23 19:00:00', 'Marriott. Golf on Fridays, spa recovery on Saturdays.'],
            ['reem.alkalbani.aida@havena.app', 'Reem Al Kalbani', '+96892112021', 'TGE-015', 'The Great Escape', '2026-11-27 09:15:00', 'Newest on The Great Escape. Still learning the gate QR and the cart routes.'],
        ];

        $units = app(UnitAssignmentService::class);
        $regionId = DB::table('communities')->where('id', $this->cid)->value('region_id');

        foreach ($households as [$email, $name, $phone, $unit, $collection, $joined, $bio]) {
            $joinedAt = Carbon::parse($joined, 'Asia/Muscat')->timezone(config('app.timezone'));
            $user = User::query()->whereRaw('LOWER(email) = ?', [strtolower($email)])->first();
            if (! $user) {
                $user = User::query()->create([
                    'name' => $name,
                    'email' => $email,
                    'phone' => $phone,
                    'password' => 'password',
                    'role' => 'resident',
                    'status' => 'active',
                    'email_verified_at' => $joinedAt,
                    'phone_verified_at' => $joinedAt,
                    'active_context' => 'resident',
                    'active_context_community_id' => $this->cid,
                ]);
                $user->forceFill(['created_at' => $joinedAt, 'updated_at' => $joinedAt])->save();
            }

            $this->userIds[$email] = (int) $user->id;

            Profile::query()->updateOrCreate(
                ['user_id' => $user->id],
                [
                    'display_name' => $name,
                    'first_name' => explode(' ', $name, 2)[0],
                    'last_name' => explode(' ', $name, 2)[1] ?? $collection,
                    'unit_number' => $unit,
                    'residence_type' => 'homeowner',
                    'bio' => $bio,
                    'region_id' => $regionId,
                ],
            );

            CommunityMembership::query()->updateOrCreate(
                ['user_id' => $user->id, 'community_id' => $this->cid],
                ['role' => 'member', 'status' => 'approved'],
            );
            DB::table('community_memberships')
                ->where('user_id', $user->id)
                ->where('community_id', $this->cid)
                ->update(['created_at' => $joinedAt, 'updated_at' => $joinedAt]);

            if ($units->unitNumberExistsInCommunity($this->cid, $unit)) {
                $units->assignUserToUnitNumber($this->cid, (int) $user->id, $unit, false, true);
            }
        }

        foreach (['zaeem.chaudhry@gmail.com', 'faisalaljamil@gmail.com', 'syed@gohavena.com'] as $email) {
            $id = (int) (DB::table('users')->whereRaw('LOWER(email) = ?', [strtolower($email)])->value('id') ?: 0);
            if ($id) {
                $this->userIds[$email] = $id;
            }
        }

        $this->command?->info('  Households: '.count($households).' villa residents across collections');
    }

    private function seedInvitations(): void
    {
        $invites = [
            ['nadia.alrawahi.aida@havena.app', 'Nadia Al Rawahi', '+96892112031', 'AIDA-NADIA', 'TGE-022'],
            ['samir.alismaili.aida@havena.app', 'Samir Al Ismaili', '+96892112032', 'AIDA-SAMIR', 'CIV-021'],
            ['lina.alkharusi.aida@havena.app', 'Lina Al Kharusi', '+96892112033', 'AIDA-LINA', 'MR-1802'],
        ];

        foreach ($invites as [$email, $name, $phone, $code, $unit]) {
            $user = User::query()->whereRaw('LOWER(email) = ?', [strtolower($email)])->first();
            if (! $user) {
                $user = User::query()->create([
                    'name' => $name,
                    'email' => $email,
                    'phone' => $phone,
                    'password' => 'password',
                    'role' => 'resident',
                    'status' => 'active',
                    'email_verified_at' => null,
                    'phone_verified_at' => null,
                ]);
            }

            Profile::query()->updateOrCreate(
                ['user_id' => $user->id],
                [
                    'display_name' => $name,
                    'unit_number' => $unit,
                    'residence_type' => 'homeowner',
                ],
            );

            InviteCode::query()->updateOrCreate(
                ['code' => $code],
                [
                    'community_id' => $this->cid,
                    'created_by' => $this->adminId,
                    'invited_user_id' => $user->id,
                    'max_uses' => 1,
                    'used_count' => 0,
                    'expires_at' => now()->addDays(21),
                    'rejected_at' => null,
                ],
            );
        }

        $this->command?->info('  Invitations: '.count($invites).' unused villa invites');
    }

    private function seedBookings(): void
    {
        $amenities = DB::table('amenities')->where('community_id', $this->cid)->pluck('id', 'name');
        $residents = array_values($this->userIds);
        if ($amenities->isEmpty() || $residents === []) {
            return;
        }

        $catalog = [
            ['Golf Course', '07:00 AM - 09:00 AM', 2, 25.0, 'Twilight-adjacent morning tee, resident rate.'],
            ['Golf Course', '03:30 PM - 05:30 PM', 3, 25.0, 'Nine holes after work, cart from the clubhouse.'],
            ['Infinity Swimming Pool', '06:30 AM - 07:30 AM', 2, 0, 'Lap swim before the heat.'],
            ['Infinity Swimming Pool', '05:00 PM - 06:00 PM', 4, 0, 'Family swim, sea-side steps.'],
            ['Fitness Centre', '06:00 AM - 07:00 AM', 1, 0, 'Strength session, aircon on low.'],
            ['Fitness Centre', '07:00 PM - 08:00 PM', 1, 0, 'Treadmill after maghrib.'],
            ['Wellness and Spa Centre', '10:00 AM - 11:30 AM', 1, 18.0, 'Resident massage, 90 minutes.'],
            ['Wellness and Spa Centre', '04:00 PM - 05:00 PM', 2, 12.0, 'Couple’s steam and quiet room.'],
            ['Outdoor Yoga Area', '06:30 AM - 07:30 AM', 8, 0, 'Ocean-facing class, mats from the store.'],
            ['Community Clubhouse', '11:00 AM - 01:00 PM', 6, 0, 'Friday family table on the terrace.'],
            ['Private Event Lounge', '07:00 PM - 10:00 PM', 16, 40.0, 'Small gathering, catering through the pantry door.'],
            ['Children\'s Play Area', '04:00 PM - 05:30 PM', 3, 0, 'After-school hour, two adults on the bench.'],
        ];

        $created = 0;
        $pending = 0;
        // Six weeks of created_at ending today, denser on the most recent two weeks.
        for ($day = 41; $day >= 0; $day--) {
            $stamp = now()->subDays($day)->setTime(8 + ($day % 10), 10 + ($day % 40), 0);
            $slotsToday = $day <= 14 ? 3 : ($day <= 28 ? 2 : 1);
            for ($n = 0; $n < $slotsToday; $n++) {
                $row = $catalog[($day + $n * 3) % count($catalog)];
                $amenityId = $amenities[$row[0]] ?? null;
                $userId = $residents[($day + $n) % count($residents)];
                if (! $amenityId || ! $userId) {
                    continue;
                }
                $date = $stamp->copy()->addDays(($day + $n) % 4 === 0 ? 2 : 0)->toDateString();
                $slot = $row[1];
                $exists = DB::table('bookings')
                    ->where('amenity_id', $amenityId)
                    ->where('user_id', $userId)
                    ->where('date', $date)
                    ->where('time_slot', $slot)
                    ->exists();
                if ($exists) {
                    continue;
                }

                $isPending = $pending < 3 && $day <= 4 && str_contains($row[0], 'Lounge');
                $fee = (float) $row[3];
                $payload = [
                    'amenity_id' => $amenityId,
                    'user_id' => $userId,
                    'date' => $date,
                    'time_slot' => $slot,
                    'guests' => $row[2],
                    'status' => $isPending ? 'pending' : 'confirmed',
                    'notes' => $row[4],
                    'created_at' => $stamp->copy()->addMinutes($n * 17),
                    'updated_at' => $stamp,
                ];
                if (Schema::hasColumn('bookings', 'booking_fee')) {
                    $payload['booking_fee'] = $fee;
                }
                if (Schema::hasColumn('bookings', 'payment_verification_status')) {
                    $payload['payment_verification_status'] = $isPending && $fee > 0
                        ? 'pending'
                        : ($fee > 0 ? 'accepted' : 'not_required');
                }
                if (Schema::hasColumn('bookings', 'payment_method') && $fee > 0 && ! $isPending) {
                    $payload['payment_method'] = 'manual';
                    $payload['payment_date'] = $stamp->copy()->subDay()->toDateString();
                    $payload['payment_reference'] = 'AIDA-BK-'.$stamp->format('md').$n.$day;
                }
                DB::table('bookings')->insert($payload);
                $created++;
                if ($isPending) {
                    $pending++;
                }
            }
        }

        $this->command?->info("  Bookings added: {$created} (pending {$pending})");
    }

    private function seedServiceRequests(): void
    {
        if (! Schema::hasTable('complaints')) {
            return;
        }

        $staff = Schema::hasTable('community_staff')
            ? DB::table('community_staff')->where('community_id', $this->cid)->pluck('id', 'staff_type')
            : collect();

        $residents = array_values(array_filter($this->userIds));
        $units = DB::table('units')->where('community_id', $this->cid)->where('kind', 'residential')->pluck('unit_number', 'id');
        $unitByNumber = $units->flip();

        $tickets = [
            // October — last month, mostly closed so resolution rate holds.
            ['Irrigation overshoot on Fairway terrace', 'landscaping', 'resolved', 'normal', '2026-10-03 09:12:00', 'FV-018', 'karim.albalushi.aida@havena.app', 'Tuesday spray is soaking the FV-018 terrace tiles. Please angle the head toward the ghaf.'],
            ['Bollard out on the coastal steps', 'electrical', 'closed', 'normal', '2026-10-06 19:40:00', 'AOV-007', 'maryam.alsiyabi.aida@havena.app', 'The last bollard before the steps is dark after 8pm. Children use that stretch from the pool.'],
            ['Gate QR hesitating at north boom', 'security', 'resolved', 'low', '2026-10-09 21:05:00', 'TGE-001', 'layla.alrashdi.aida@havena.app', 'Resident QR took three scans last night. Boom opened on the fourth. Logging the pattern.'],
            ['Clubhouse restroom soap empty', 'housekeeping', 'closed', 'low', '2026-10-11 14:20:00', 'TGE-008', 'huda.alfarsi.aida@havena.app', 'Family restroom dispenser was dry during brunch. Room itself was fine.'],
            ['AC not holding 22°C after sunset', 'maintenance', 'resolved', 'high', '2026-10-14 18:30:00', 'TGV-005', 'tariq.allawati.aida@havena.app', 'Master bedroom unit runs but the room sits at 26°C. Filter cleaned Sunday.'],
            ['Play-area shade tear', 'amenities', 'closed', 'normal', '2026-10-17 16:10:00', 'SH-014', 'sara.alharthy.aida@havena.app', 'Corner panel on the east shade has split. Kids still use the other two bays.'],
            ['Visitor bay V-4 boom slow', 'parking', 'resolved', 'low', '2026-10-20 20:15:00', 'CIV-006', 'hassan.alkindi.aida@havena.app', 'Guest QR for V-4 paused five seconds before lifting. Happened twice this week.'],
            ['Drip on the spa changing-room ceiling', 'plumbing', 'closed', 'normal', '2026-10-22 11:45:00', 'TCV-003', 'amal.alzadjali.aida@havena.app', 'Slow drip above locker 12. Floor is dry, just the ceiling stain spreading.'],
            ['Wadi-edge trail washout after rain', 'landscaping', 'resolved', 'normal', '2026-10-25 08:05:00', 'CIV-013', 'daniel.whitmore.aida@havena.app', 'Loose stones on the lower trail after Thursday’s rain. I used the marked coastal path.'],
            ['Pool step algae, sea side', 'maintenance', 'closed', 'normal', '2026-10-28 06:50:00', 'SH-002', 'noor.alhinai.aida@havena.app', 'Green film on the second step at 6:40am. Not the whole pool.'],
            ['Yoga deck storage latch broken', 'amenities', 'resolved', 'low', '2026-10-30 07:20:00', 'TGE-008', 'huda.alfarsi.aida@havena.app', 'Mat cupboard will not stay closed. Mats blew onto the lawn this morning.'],
            // November — mix of live and closed, spread across weeks.
            ['Contractor without a badge on TGE2', 'security', 'in_progress', 'high', '2026-11-02 10:35:00', 'TGE2-003', 'ahmed.alshukaili.aida@havena.app', 'Two men measuring the side wall this morning, no host and no badge. Gatehouse has been called.'],
            ['Rising-main pressure drop, Sunrise Haven', 'water', 'assigned', 'high', '2026-11-05 05:50:00', 'SH-014', 'sara.alharthy.aida@havena.app', 'Pressure fell from 2am. Kettles filled. Fairway seems fine, so it may be our line.'],
            ['Gym treadmill 3 belt slip', 'amenities', 'resolved', 'normal', '2026-11-08 18:25:00', 'MR-1204', 'priya.menon.aida@havena.app', 'Belt hesitates around minute twelve. I moved to 2. Logging it for the vendor.'],
            ['Garden waste left by the FV-024 gate', 'cleaning', 'closed', 'low', '2026-11-10 09:00:00', 'FV-024', 'elena.costa.aida@havena.app', 'Palm fronds from Monday’s trim still on the verge. Truck usually comes Tuesday.'],
            ['Lounge pantry door sticking', 'maintenance', 'in_progress', 'normal', '2026-11-13 19:40:00', 'TCV-009', 'fatima.alriyami.aida@havena.app', 'Event lounge pantry door catches on the frame. Caterer had to use the main door.'],
            ['Street light flicker, Azure path', 'electrical', 'submitted', 'normal', '2026-11-16 20:10:00', 'AOV-023', 'aisha.alabri.aida@havena.app', 'Bollard between AOV-023 and the coastal steps flickers after 8. Only dark stretch from the pool.'],
            ['Irrigation overspray onto SH-020 tiles', 'landscaping', 'assigned', 'normal', '2026-11-19 07:15:00', 'SH-020', 'majid.almoosawi.aida@havena.app', 'Head nearest the terrace is ten degrees too far toward the house. Same as last season.'],
            ['Spa steam room temperature low', 'amenities', 'in_progress', 'normal', '2026-11-22 16:05:00', 'MR-1508', 'james.harrington.aida@havena.app', 'Steam room sat at 38°C at 4pm. Usually closer to 45. Session was short.'],
            ['North-gate visitor printer jam', 'parking', 'submitted', 'low', '2026-11-25 12:40:00', 'TGE-015', 'reem.alkalbani.aida@havena.app', 'Guest ticket would not print. Marshal wrote the bay number by hand. Fine, just flagging it.'],
            ['Common-area dust after the wind', 'housekeeping', 'resolved', 'low', '2026-11-28 08:55:00', 'FV-004', 'yusuf.albusaidi.aida@havena.app', 'Clubhouse lobby film of dust after yesterday’s coastal wind. Usual after a shamal.'],
        ];

        $added = 0;
        foreach ($tickets as [$title, $category, $status, $priority, $created, $unit, $email, $body]) {
            $userId = $this->userIds[$email] ?? (int) (DB::table('users')->where('email', $email)->value('id') ?: 0);
            if ($userId === 0) {
                continue;
            }
            $exists = DB::table('complaints')
                ->where('community_id', $this->cid)
                ->where('title', $title)
                ->where('reporter_user_id', $userId)
                ->exists();
            if ($exists) {
                continue;
            }

            $createdAt = Carbon::parse($created, 'Asia/Muscat')->timezone(config('app.timezone'));
            $resolved = in_array($status, ['resolved', 'closed'], true);
            $unitId = $unitByNumber[$unit] ?? null;
            $payload = [
                'reference' => 'PENDING',
                'type' => 'maintenance',
                'routed_to' => 'community_admin',
                'community_id' => $this->cid,
                'unit_id' => $unitId,
                'unit_number_snapshot' => $unit,
                'reporter_user_id' => $userId,
                'reporter_name_snapshot' => DB::table('users')->where('id', $userId)->value('name'),
                'category' => $category,
                'priority' => $priority,
                'title' => $title,
                'description' => $body,
                'status' => $status,
                'resolved_at' => $resolved ? $createdAt->copy()->addDays(2) : null,
                'closed_at' => $status === 'closed' ? $createdAt->copy()->addDays(3) : null,
                'created_at' => $createdAt,
                'updated_at' => $createdAt->copy()->addHours(6),
            ];
            if (Schema::hasColumn('complaints', 'assigned_staff_id')) {
                $dept = match ($category) {
                    'landscaping' => 'landscaping',
                    'housekeeping', 'cleaning' => 'housekeeping',
                    'security', 'parking' => 'security',
                    default => 'maintenance',
                };
                $payload['assigned_staff_id'] = $staff[$dept] ?? $staff['management'] ?? null;
            }
            if (Schema::hasColumn('complaints', 'resolution_due_at') && ! $resolved) {
                $payload['resolution_due_at'] = $createdAt->copy()->addDays($priority === 'high' ? 2 : 5);
            }

            $id = (int) DB::table('complaints')->insertGetId($payload);
            DB::table('complaints')->where('id', $id)->update([
                'reference' => 'CMP-'.str_pad((string) $id, 6, '0', STR_PAD_LEFT),
            ]);
            $added++;
        }

        $this->command?->info("  Service requests added: {$added}");
    }

    private function seedActivity(): void
    {
        if (! Schema::hasTable('activity_logs')) {
            return;
        }

        $marker = '[AIDA-LIVE]';
        if (DB::table('activity_logs')->where('description', 'like', $marker.'%')->exists()) {
            $this->command?->info('  Activity already filled');

            return;
        }

        $actors = array_values($this->userIds);
        if ($actors === []) {
            return;
        }
        $actors[] = $this->adminId;

        $events = [
            ['booking_confirmed', 'Confirmed a Golf Course tee for Saturday morning.', 'Booking'],
            ['booking_confirmed', 'Confirmed Infinity Pool family swim.', 'Booking'],
            ['amenity_booking_requested', 'Requested the Private Event Lounge for a family dinner.', 'Booking'],
            ['complaint_submitted', 'Logged irrigation overshoot on a Fairway terrace.', 'Complaint'],
            ['complaint_resolved', 'Closed the north-gate QR hesitation after the reader was reseated.', 'Complaint'],
            ['notice_published', 'Published the coastal high-wind advisory for this evening.', 'Notice'],
            ['event_published', 'Published Friday brunch at the Community Clubhouse.', 'Notice'],
            ['member_approved', 'Approved a new household on Sunrise Haven.', 'Member'],
            ['document_signed', 'House rules acknowledgement signed for a Fairway villa.', 'Document'],
            ['feed_post_published', 'Shared photos from the coastal photography walk.', 'Post'],
            ['bill_paid', 'Community service charge marked paid for November.', 'Billing'],
            ['staff_assigned', 'Assigned landscape to the Sunrise Haven irrigation ticket.', 'Complaint'],
        ];

        $hours = [6, 7, 9, 11, 13, 15, 16, 18, 19, 21, 22, 23];
        $added = 0;
        for ($i = 0; $i < 56; $i++) {
            $event = $events[$i % count($events)];
            $when = now()->subDays($i % 40)->setTime($hours[$i % count($hours)], ($i * 7) % 60, 0);
            $userId = $actors[$i % count($actors)];
            $row = [
                'log_type' => 'user',
                'user_id' => $userId,
                'action' => $event[0],
                'description' => $marker.' '.$event[1],
                'entity_type' => $event[2],
                'severity' => 'info',
                'created_at' => $when,
                'updated_at' => $when,
            ];
            foreach ([
                'actor_user_id' => $userId,
                'actor_role' => $userId === $this->adminId ? 'community_admin' : 'resident',
                'actor_type' => $userId === $this->adminId ? 'admin' : 'resident',
                'community_id' => $this->cid,
                'module' => $event[2],
                'status' => 'ok',
            ] as $column => $value) {
                if (Schema::hasColumn('activity_logs', $column)) {
                    $row[$column] = $value;
                }
            }
            DB::table('activity_logs')->insert($row);
            $added++;
        }

        $this->command?->info("  Activity events: {$added}");
    }
}
