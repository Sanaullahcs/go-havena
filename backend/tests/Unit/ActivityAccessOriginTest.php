<?php

namespace Tests\Unit;

use App\Services\ActivityLogService;
use Tests\TestCase;

class ActivityAccessOriginTest extends TestCase
{
    public function test_client_label_names_the_browser_and_device(): void
    {
        $this->assertSame(
            'Chrome on Windows',
            ActivityLogService::clientLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'),
        );
        $this->assertSame(
            'Safari on iPhone',
            ActivityLogService::clientLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'),
        );
        $this->assertSame(
            'Havena app on iPhone',
            ActivityLogService::clientLabel('Expo/2.29.0 CFNetwork/1.0 Darwin/23.0.0'),
        );
        $this->assertSame('This computer', ActivityLogService::placeLabel('127.0.0.1'));
        $this->assertSame('203.0.113.10', ActivityLogService::placeLabel('203.0.113.10'));
        $this->assertSame('Web admin', ActivityLogService::channelLabel('web-admin'));
        $this->assertSame('Mobile app', ActivityLogService::channelLabel('mobile'));
    }

    public function test_describe_access_names_who_signed_in_and_from_where(): void
    {
        $row = (object) [
            'action' => 'login',
            'user_name' => 'Alex Rivera',
            'user_role' => 'resident',
            'user_id' => 4,
            'community_id' => 9,
            'ip_address' => '203.0.113.10',
            'user_agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'meta' => json_encode(['channel' => 'web-admin']),
        ];

        $access = ActivityLogService::describeAccess($row, [9 => 'Palm Residences'], ['4:9' => '202']);

        $this->assertNotNull($access);
        $this->assertSame('Signed in to Palm Residences · Unit 202', $access['summary']);
        $this->assertSame('Chrome on Windows · 203.0.113.10', $access['origin']);
        $this->assertSame(
            'Alex Rivera (Resident) signed in to Palm Residences · Unit 202 from Chrome on Windows · 203.0.113.10',
            $access['description'],
        );
    }

    public function test_failed_sign_in_keeps_the_attempted_email_when_the_account_is_unknown(): void
    {
        $row = (object) [
            'action' => 'failed_login',
            'user_name' => null,
            'user_role' => null,
            'user_id' => null,
            'community_id' => null,
            'ip_address' => '198.51.100.8',
            'user_agent' => null,
            'meta' => json_encode([
                'actor_name' => 'System',
                'actor_role_label' => 'System',
                'channel' => 'email',
                'identifier' => 'no-such-person@example.com',
            ]),
        ];

        $access = ActivityLogService::describeAccess($row);

        $this->assertNotNull($access);
        $this->assertSame('Sign-in failed', $access['summary']);
        $this->assertSame('no-such-person@example.com', $access['attempted_as']);
        $this->assertSame('198.51.100.8', $access['origin']);
        $this->assertSame('Email', $access['channel']);
        $this->assertSame(
            'no-such-person@example.com sign-in failed from 198.51.100.8',
            $access['description'],
        );
    }
}
