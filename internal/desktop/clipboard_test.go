package desktop

import "testing"

func TestCopyImagePNGValidation(t *testing.T) {
	app := &App{}
	if err := app.CopyImagePNG("data:image/jpeg;base64,AAAA"); err == nil {
		t.Fatal("expected error for non-PNG data URL")
	}
	if err := app.CopyImagePNG("data:image/png;base64,!!!not-base64!!!"); err == nil {
		t.Fatal("expected error for invalid base64 payload")
	}
	if err := app.CopyImagePNG("data:image/png;base64,"); err == nil {
		t.Fatal("expected error for empty PNG payload")
	}
}
