package appicon

import (
	"bytes"
	"image/png"
	"os"
	"testing"
)

func TestApplicationAndDocumentIcons(t *testing.T) {
	packaged, err := os.ReadFile("../../build/appicon.png")
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Equal(packaged, animePNG) {
		t.Fatal("launching the application must change the Dock icon")
	}
	document, err := os.ReadFile("../../build/document.png")
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(document, animePNG) {
		t.Fatal("document icon must match the rounded Dock icon")
	}
}

func TestEmbeddedAnimeIcon(t *testing.T) {
	image, err := png.Decode(bytes.NewReader(animePNG))
	if err != nil {
		t.Fatal(err)
	}
	if image.Bounds().Dx() != 1024 || image.Bounds().Dy() != 1024 {
		t.Fatalf("unexpected icon dimensions: %v", image.Bounds())
	}
	_, _, _, alpha := image.At(0, 0).RGBA()
	if alpha != 0 {
		t.Fatal("icon outer margin must be transparent")
	}
	_, _, _, alpha = image.At(512, 512).RGBA()
	if alpha < 64000 {
		t.Fatalf("icon center must remain visible: alpha=%d", alpha)
	}
}
