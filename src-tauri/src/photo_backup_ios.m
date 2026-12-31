#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <Photos/Photos.h>

typedef void (*TeleDrivePhotoBackupCallback)(const char *json_utf8, void *ctx);
typedef void (*TeleDrivePhotoDeleteCallback)(int success, void *ctx);

static const char *td_status_str(PHAuthorizationStatus st) {
    switch (st) {
        case PHAuthorizationStatusAuthorized: return "authorized";
        case PHAuthorizationStatusLimited: return "limited";
        case PHAuthorizationStatusDenied: return "denied";
        case PHAuthorizationStatusRestricted: return "restricted";
        default: return "notDetermined";
    }
}
// request=1 triggers the iOS permission prompt when notDetermined.
void teledrive_ios_photo_authorization(int request, TeleDrivePhotoBackupCallback cb, void *ctx) {
    PHAuthorizationStatus st = [PHPhotoLibrary authorizationStatusForAccessLevel:PHAccessLevelReadWrite];
    if (request && st == PHAuthorizationStatusNotDetermined) {
        [PHPhotoLibrary requestAuthorizationForAccessLevel:PHAccessLevelReadWrite
            handler:^(PHAuthorizationStatus s2) { cb(td_status_str(s2), ctx); }];
    } else cb(td_status_str(st), ctx);
}
void teledrive_ios_open_app_settings(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSURL *u = [NSURL URLWithString:UIApplicationOpenSettingsURLString];
        if (u) [[UIApplication sharedApplication] openURL:u options:@{} completionHandler:nil];
    });
}
void teledrive_ios_set_keep_screen_on(int enabled) {
    dispatch_async(dispatch_get_main_queue(), ^{
        [UIApplication sharedApplication].idleTimerDisabled = enabled != 0;
    });
}

void teledrive_ios_scan_new_media(const char *uploaded_json, int include_videos,
                                  double max_video_mb, int limit,
                                  TeleDrivePhotoBackupCallback cb, void *ctx) {
    NSString *json = uploaded_json ? [NSString stringWithUTF8String:uploaded_json] : @"[]";
    NSArray *uploaded = [NSJSONSerialization JSONObjectWithData:[json dataUsingEncoding:NSUTF8StringEncoding]
                                                        options:0 error:nil];
    NSSet *uploadedSet = [NSSet setWithArray:uploaded ?: @[]];
    [PHPhotoLibrary requestAuthorizationForAccessLevel:PHAccessLevelReadWrite
                                               handler:^(PHAuthorizationStatus status) {
        if (status != PHAuthorizationStatusAuthorized && status != PHAuthorizationStatusLimited) {
            NSString *o = [NSString stringWithFormat:@"{\"status\":\"%s\",\"total\":0,\"items\":[]}", td_status_str(status)];
            cb(o.UTF8String, ctx); return;
        }
        PHFetchOptions *opts = [PHFetchOptions new];
        opts.sortDescriptors = @[[NSSortDescriptor sortDescriptorWithKey:@"creationDate" ascending:YES]];
        if (!include_videos)
            opts.predicate = [NSPredicate predicateWithFormat:@"mediaType == %d", PHAssetMediaTypeImage];
        PHFetchResult<PHAsset *> *assets = [PHAsset fetchAssetsWithOptions:opts];
        NSMutableArray *results = [NSMutableArray array];
        NSString *dir = [NSTemporaryDirectory() stringByAppendingPathComponent:@"teledrive_sync"];
        [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES
                                                   attributes:nil error:nil];
        dispatch_group_t group = dispatch_group_create();
        __block int count = 0;
        __block int totalRemaining = 0;
        [assets enumerateObjectsUsingBlock:^(PHAsset *asset, NSUInteger idx, BOOL *stop) {
            if ([uploadedSet containsObject:asset.localIdentifier]) return;
            NSArray<PHAssetResource *> *res = [PHAssetResource assetResourcesForAsset:asset];
            PHAssetResource *resource = nil;
            for (PHAssetResource *r in res)
                if (r.type == PHAssetResourceTypePhoto || r.type == PHAssetResourceTypeVideo ||
                    r.type == PHAssetResourceTypeFullSizePhoto) { resource = r; break; }
            if (!resource) resource = res.firstObject;
            if (!resource) return;
            NSNumber *size = [resource valueForKey:@"fileSize"];
            if (asset.mediaType == PHAssetMediaTypeVideo && size &&
                size.doubleValue / 1048576.0 > max_video_mb) return;
            totalRemaining++;
            if (count >= limit) return;
            count++;
            NSString *safe = [resource.originalFilename stringByReplacingOccurrencesOfString:@"/" withString:@"_"];
            NSString *dest = [dir stringByAppendingPathComponent:
                [NSString stringWithFormat:@"%@_%@", NSUUID.UUID.UUIDString, safe]];
            PHAssetResourceRequestOptions *ro = [PHAssetResourceRequestOptions new];
            ro.networkAccessAllowed = YES;
            dispatch_group_enter(group);
            [[PHAssetResourceManager defaultManager] writeDataForAssetResource:resource
                toFile:[NSURL fileURLWithPath:dest] options:ro
                completionHandler:^(NSError *error) {
                    if (!error) {
                        @synchronized (results) {
                            [results addObject:@{
                                @"localIdentifier": asset.localIdentifier,
                                @"filePath": dest,
                                @"fileName": resource.originalFilename ?: safe,
                                @"creationDate": @((asset.creationDate.timeIntervalSince1970) * 1000),
                                @"mediaType": asset.mediaType == PHAssetMediaTypeVideo ? @"video" : @"image",
                                @"fileSize": size ?: @0}];
                        }
                    }
                    dispatch_group_leave(group);
                }];
        }];
        dispatch_group_notify(group, dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
            NSDictionary *payload = @{@"status": [NSString stringWithUTF8String:td_status_str(status)],
                @"total": @(totalRemaining), @"items": results};
            NSData *data = [NSJSONSerialization dataWithJSONObject:payload options:0 error:nil];
            NSString *out = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] ?: @"{}";
            cb(out.UTF8String, ctx);
        });
    }];
}

void teledrive_ios_delete_assets(const char *ids_json, TeleDrivePhotoDeleteCallback cb, void *ctx) {
    NSString *json = ids_json ? [NSString stringWithUTF8String:ids_json] : @"[]";
    NSArray *ids = [NSJSONSerialization JSONObjectWithData:[json dataUsingEncoding:NSUTF8StringEncoding]
                                                   options:0 error:nil];
    if (!ids.count) { cb(0, ctx); return; }
    PHFetchResult<PHAsset *> *assets = [PHAsset fetchAssetsWithLocalIdentifiers:ids options:nil];
    [[PHPhotoLibrary sharedPhotoLibrary] performChanges:^{
        [PHAssetChangeRequest deleteAssets:assets];
    } completionHandler:^(BOOL success, NSError *error) { cb(success ? 1 : 0, ctx); }];
}

void teledrive_ios_remove_temp_file(const char *path) {
    if (path) [[NSFileManager defaultManager] removeItemAtPath:[NSString stringWithUTF8String:path] error:nil];
}
