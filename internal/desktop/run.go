package desktop

import (
	"fmt"
	"io/fs"
	"regexp"
	"strconv"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/menu/keys"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func windowBackground(frontend fs.FS) (*options.RGBA, error) {
	css, err := fs.ReadFile(frontend, "styles/colors.css")
	if err != nil {
		return nil, err
	}
	match := regexp.MustCompile(`(?m)^\s*--color-surface:\s*#([[:xdigit:]]{6})\s*;`).FindSubmatch(css)
	if match == nil {
		return nil, fmt.Errorf("styles/colors.css: --color-surface must be a six-digit hex color")
	}
	rgb, err := strconv.ParseUint(string(match[1]), 16, 24)
	if err != nil {
		return nil, err
	}
	return &options.RGBA{R: uint8(rgb >> 16), G: uint8(rgb >> 8), B: uint8(rgb), A: 255}, nil
}

func Run(frontend fs.FS) error {
	app, err := NewApp()
	if err != nil {
		return err
	}
	background, err := windowBackground(frontend)
	if err != nil {
		return err
	}
	appMenu := menu.NewMenuFromItems(menu.AppMenu())
	appMenu.AddSubmenu("文件").AddText("关闭窗口", keys.CmdOrCtrl("w"), func(_ *menu.CallbackData) {
		runtime.EventsEmit(app.ctx, "window:closing")
	})
	appMenu.Append(menu.EditMenu())
	appMenu.Append(menu.WindowMenu())

	return wails.Run(&options.App{
		Menu:  appMenu,
		Title: "OpenMind", Width: 1440, Height: 900, MinWidth: 980, MinHeight: 640,
		BackgroundColour: background,
		DragAndDrop:      &options.DragAndDrop{EnableFileDrop: true},
		AssetServer:      &assetserver.Options{Assets: frontend, Handler: app.documentAssetHandler()},
		OnStartup:        app.startup, OnDomReady: app.domReady, OnShutdown: app.shutdown, OnBeforeClose: app.beforeClose,
		Bind:               []interface{}{app},
		SingleInstanceLock: &options.SingleInstanceLock{UniqueId: "openmind-local-mvp-01"},
		Mac:                &mac.Options{OnFileOpen: app.onFileOpen, TitleBar: &mac.TitleBar{TitlebarAppearsTransparent: true, HideTitle: true, FullSizeContent: false}, About: &mac.AboutInfo{Title: "OpenMind", Message: "Markdown 是你的思维原稿"}},
	})
}
