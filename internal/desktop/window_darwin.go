package desktop

import (
	"encoding/base64"
	"fmt"
	"os"
	"strings"

	"openmind/internal/window"
	"openmind/internal/workspace"
)

func (a *App) DragFile(path string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.workspace == nil {
		return fmt.Errorf("请先选择工作区")
	}
	full, err := a.workspace.Resolve(path, false)
	if err != nil {
		return err
	}
	info, err := os.Lstat(full)
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || !workspace.IsMarkdown(info.Name()) {
		return fmt.Errorf("只能拖出 Markdown 文件")
	}
	window.DragFile(full)
	return nil
}

func (a *App) ToggleWindowMaximise() {
	window.ToggleMaximise()
}

func (a *App) FinishWindowClose() {
	window.Hide()
}

func (a *App) SetCompactWindow(enabled, mind bool) error {
	return window.SetCompact(enabled, mind)
}

func (a *App) CopyImagePNG(dataURL string) error {
	const prefix = "data:image/png;base64,"
	if !strings.HasPrefix(dataURL, prefix) {
		return fmt.Errorf("无效的 PNG 数据")
	}
	data, err := base64.StdEncoding.DecodeString(strings.TrimSpace(strings.TrimPrefix(dataURL, prefix)))
	if err != nil {
		return fmt.Errorf("无法解析 PNG 数据：%w", err)
	}
	return window.CopyPNG(data)
}
