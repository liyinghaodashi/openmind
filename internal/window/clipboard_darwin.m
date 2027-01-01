#import <Cocoa/Cocoa.h>

int om_copy_png_to_clipboard(const void *bytes, int length) {
    if (bytes == NULL || length <= 0) {
        return 1;
    }
    @autoreleasepool {
        NSData *pngData = [NSData dataWithBytes:bytes length:(NSUInteger)length];
        if (pngData == nil) {
            return 1;
        }
        __block int result = 0;
        void (^writeBlock)(void) = ^{
            NSPasteboard *pasteboard = [NSPasteboard generalPasteboard];
            [pasteboard clearContents];
            if (![pasteboard setData:pngData forType:NSPasteboardTypePNG]) {
                result = 2;
            }
        };
        if ([NSThread isMainThread]) {
            writeBlock();
        } else {
            dispatch_sync(dispatch_get_main_queue(), writeBlock);
        }
        return result;
    }
}
