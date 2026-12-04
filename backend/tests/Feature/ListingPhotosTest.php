<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\CommunityMembership;
use App\Models\Region;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ListingPhotosTest extends TestCase
{
    use RefreshDatabase;

    private function seedCommunityWithResident(): array
    {
        $region = Region::query()->create([
            'title'       => 'Cairo Metro',
            'area'        => 'Cairo',
            'users_label' => '0 users',
            'sort_order'  => 1,
            'status'      => 'active',
        ]);

        $community = Community::query()->create([
            'name'          => 'Oak Valley',
            'region_id'     => $region->id,
            'region'        => $region->title,
            'status'        => 'active',
            'review_status' => 'approved',
        ]);

        $resident = User::factory()->create([
            'role'   => 'resident',
            'status' => 'active',
            'phone'  => '+201700000041',
        ]);

        CommunityMembership::query()->create([
            'user_id'      => $resident->id,
            'community_id' => $community->id,
            'role'         => 'member',
            'status'       => 'approved',
        ]);

        return compact('community', 'resident');
    }

    public function test_listing_image_upload_endpoint_returns_url(): void
    {
        Storage::fake('public');
        ['community' => $community, 'resident' => $resident] = $this->seedCommunityWithResident();

        Sanctum::actingAs($resident);

        $file = UploadedFile::fake()->create('listing.jpg', 100, 'image/jpeg');

        $response = $this->postJson('/api/v1/listings/upload-image', [
            'image' => $file,
        ], [
            'X-Community-Id' => (string) $community->id,
        ])->assertOk();

        $imageUrl = $response->json('data.image_url');
        $this->assertNotEmpty($imageUrl);
        $this->assertStringContainsString('/storage/listings/', $imageUrl);
        Storage::disk('public')->assertExists('listings/'.basename(parse_url($imageUrl, PHP_URL_PATH)));
    }

    public function test_resident_can_create_listing_with_six_images(): void
    {
        Storage::fake('public');
        ['community' => $community, 'resident' => $resident] = $this->seedCommunityWithResident();

        Sanctum::actingAs($resident);

        $images = [];
        for ($i = 1; $i <= 6; $i++) {
            $upload = $this->postJson('/api/v1/listings/upload-image', [
                'image' => UploadedFile::fake()->create("photo-{$i}.jpg", 100, 'image/jpeg'),
            ], [
                'X-Community-Id' => (string) $community->id,
            ])->assertOk();

            $images[] = $upload->json('data.image_url');
        }

        $create = $this->postJson('/api/v1/listings', [
            'type'        => 'for_sale',
            'title'       => 'Vintage Dining Table',
            'description' => 'Solid wood table in great condition.',
            'price'       => 250,
            'category'    => 'Furniture',
            'condition'   => 'Good',
            'images'      => $images,
        ], [
            'X-Community-Id' => (string) $community->id,
        ])->assertCreated();

        $this->assertSame('pending', $create->json('data.status'));

        $listingId = $create->json('data.id');

        $this->getJson('/api/v1/listings/'.$listingId, [
            'X-Community-Id' => (string) $community->id,
        ])
            ->assertOk()
            ->assertJsonCount(6, 'data.images');
    }

    public function test_create_listing_rejects_more_than_six_images(): void
    {
        ['community' => $community, 'resident' => $resident] = $this->seedCommunityWithResident();

        Sanctum::actingAs($resident);

        $images = [];
        for ($i = 1; $i <= 7; $i++) {
            $images[] = "/storage/listings/photo-{$i}.jpg";
        }

        $this->postJson('/api/v1/listings', [
            'type'        => 'for_sale',
            'title'       => 'Too many photos',
            'description' => 'Should fail validation.',
            'price'       => 10,
            'category'    => 'Other',
            'condition'   => 'Like New',
            'images'      => $images,
        ], [
            'X-Community-Id' => (string) $community->id,
        ])->assertStatus(422);
    }

    public function test_create_listing_requires_price_and_category(): void
    {
        ['community' => $community, 'resident' => $resident] = $this->seedCommunityWithResident();

        Sanctum::actingAs($resident);

        $this->postJson('/api/v1/listings', [
            'type'        => 'for_sale',
            'title'       => 'Missing fields',
            'description' => 'No price or category.',
        ], [
            'X-Community-Id' => (string) $community->id,
        ])->assertStatus(422);

        $this->postJson('/api/v1/listings', [
            'type'        => 'wanted',
            'title'       => 'Not allowed type',
            'description' => 'Wanted listings are no longer supported.',
            'price'       => 10,
            'category'    => 'Other',
            'condition'   => 'Good',
        ], [
            'X-Community-Id' => (string) $community->id,
        ])->assertStatus(422);
    }

    public function test_create_listing_rejects_meaningless_titles(): void
    {
        ['community' => $community, 'resident' => $resident] = $this->seedCommunityWithResident();

        Sanctum::actingAs($resident);

        $headers = ['X-Community-Id' => (string) $community->id];
        $message = \App\Support\ListingTitle::MEANINGFUL_MESSAGE;
        $minMessage = \App\Support\ListingTitle::MIN_LENGTH_MESSAGE;

        foreach (['123456', '@#$%^&*', 'M@#$%^&*', 'A!!!!@@@@', '🏠📱🚗'] as $badTitle) {
            $this->postJson('/api/v1/listings', [
                'type'        => 'for_sale',
                'title'       => $badTitle,
                'description' => 'Meaningless titles should be rejected.',
                'price'       => 25,
                'category'    => 'Other',
                'condition'   => 'Good',
            ], $headers)
                ->assertStatus(422)
                ->assertJsonValidationErrors(['title'])
                ->assertJsonFragment(['title' => [$message]]);
        }

        foreach (['ab', '  ab  ', 'A'] as $shortTitle) {
            $this->postJson('/api/v1/listings', [
                'type'        => 'for_sale',
                'title'       => $shortTitle,
                'description' => 'Short titles should be rejected.',
                'price'       => 25,
                'category'    => 'Other',
                'condition'   => 'Good',
            ], $headers)
                ->assertStatus(422)
                ->assertJsonValidationErrors(['title'])
                ->assertJsonFragment(['title' => [$minMessage]]);
        }

        $this->postJson('/api/v1/listings', [
            'type'        => 'service',
            'title'       => 'xy',
            'description' => 'Service listings use the same title length rules.',
            'price'       => 40,
            'category'    => 'Cleaning',
        ], $headers)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['title'])
            ->assertJsonFragment(['title' => [$minMessage]]);

        $this->postJson('/api/v1/listings', [
            'type'        => 'service',
            'title'       => 'M@#$%^&*',
            'description' => 'Service listings use the same title rules.',
            'price'       => 40,
            'category'    => 'Cleaning',
        ], $headers)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['title'])
            ->assertJsonFragment(['title' => [$message]]);

        $this->postJson('/api/v1/listings', [
            'type'        => 'for_sale',
            'title'       => 'Bag',
            'description' => 'Three-character meaningful titles should be allowed.',
            'price'       => 5,
            'category'    => 'Other',
            'condition'   => 'Good',
        ], $headers)
            ->assertCreated()
            ->assertJsonPath('data.status', fn ($status) => in_array($status, ['pending', 'approved'], true));

        $this->postJson('/api/v1/listings', [
            'type'        => 'for_sale',
            'title'       => 'iPhone 15 Pro Max',
            'description' => 'Mixed letter and number titles should be allowed.',
            'price'       => 700,
            'category'    => 'Electronics',
            'condition'   => 'Like New',
        ], $headers)
            ->assertCreated()
            ->assertJsonPath('data.status', fn ($status) => in_array($status, ['pending', 'approved'], true));

        $this->postJson('/api/v1/listings', [
            'type'        => 'service',
            'title'       => 'Lawn mowing & yard cleanup',
            'description' => 'Service titles with punctuation should be allowed.',
            'price'       => 40,
            'category'    => 'Cleaning',
        ], $headers)
            ->assertCreated()
            ->assertJsonPath('data.status', fn ($status) => in_array($status, ['pending', 'approved'], true));

        $tooLong = str_repeat('A', \App\Support\ListingTitle::MAX_LENGTH + 1);
        $this->postJson('/api/v1/listings', [
            'type'        => 'for_sale',
            'title'       => $tooLong,
            'description' => 'Titles over 200 characters should be rejected.',
            'price'       => 25,
            'category'    => 'Other',
            'condition'   => 'Good',
        ], $headers)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['title']);
    }

    public function test_update_listing_rejects_meaningless_titles(): void
    {
        ['community' => $community, 'resident' => $resident] = $this->seedCommunityWithResident();

        Sanctum::actingAs($resident);

        $create = $this->postJson('/api/v1/listings', [
            'type'        => 'for_sale',
            'title'       => 'Dining Table (6 Chairs)',
            'description' => 'Solid oak dining set.',
            'price'       => 150,
            'category'    => 'Furniture',
            'condition'   => 'Good',
        ], [
            'X-Community-Id' => (string) $community->id,
        ])->assertCreated();

        $id = (int) $create->json('data.id');

        $this->patchJson('/api/v1/listings/'.$id, [
            'title' => 'M@#$%^&*',
        ], [
            'X-Community-Id' => (string) $community->id,
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['title'])
            ->assertJsonFragment(['title' => [\App\Support\ListingTitle::MEANINGFUL_MESSAGE]]);

        $this->patchJson('/api/v1/listings/'.$id, [
            'title' => 'Samsung 43" Smart TV',
        ], [
            'X-Community-Id' => (string) $community->id,
        ])->assertOk();
    }
}
