#import <Cocoa/Cocoa.h>

@interface OMFileDragSource : NSObject <NSDraggingSource>
@end

@implementation OMFileDragSource
- (NSDragOperation)draggingSession:(NSDraggingSession *)session
    sourceOperationMaskForDraggingContext:(NSDraggingContext)context {
    return context == NSDraggingContextOutsideApplication ? NSDragOperationCopy : NSDragOperationNone;
}
@end

void om_drag_file(const char *path) {
    @autoreleasepool {
        NSURL *url = [NSURL fileURLWithPath:[NSString stringWithUTF8String:path]];
        dispatch_async(dispatch_get_main_queue(), ^{
            NSWindow *window = NSApp.keyWindow;
            if (!window || window.attachedSheet || !(NSEvent.pressedMouseButtons & 1)) return;

            NSView *view = window.contentView;
            NSPoint location = window.mouseLocationOutsideOfEventStream;
            NSPoint point = [view convertPoint:location fromView:nil];
            if (NSPointInRect(point, view.bounds)) return;

            // Wails delivers the request after the original mouseDragged event has returned.
            NSEvent *event = [NSEvent mouseEventWithType:NSEventTypeLeftMouseDragged
                location:location modifierFlags:NSEvent.modifierFlags
                timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:window.windowNumber
                context:nil eventNumber:0 clickCount:1 pressure:1];
            NSDraggingItem *item = [[[NSDraggingItem alloc] initWithPasteboardWriter:url] autorelease];
            NSImage *icon = [NSWorkspace.sharedWorkspace iconForFile:url.path];
            [item setDraggingFrame:NSMakeRect(point.x - 16, point.y - 16, 32, 32) contents:icon];
            static OMFileDragSource *source;
            if (!source) source = [OMFileDragSource new];
            [view beginDraggingSessionWithItems:@[item] event:event source:source];
        });
    }
}
