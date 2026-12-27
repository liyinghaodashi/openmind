package window

/*
#include <stdlib.h>
void om_drag_file(const char *path);
*/
import "C"

import "unsafe"

func DragFile(path string) {
	name := C.CString(path)
	defer C.free(unsafe.Pointer(name))
	C.om_drag_file(name)
}
