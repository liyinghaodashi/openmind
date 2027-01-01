package window

/*
#cgo LDFLAGS: -framework Cocoa
int om_copy_png_to_clipboard(const void *bytes, int length);
*/
import "C"

import (
	"fmt"
	"unsafe"
)

func CopyPNG(data []byte) error {
	if len(data) == 0 {
		return fmt.Errorf("图片数据为空")
	}
	code := C.om_copy_png_to_clipboard(unsafe.Pointer(&data[0]), C.int(len(data)))
	if code != 0 {
		return fmt.Errorf("写入剪贴板失败")
	}
	return nil
}
