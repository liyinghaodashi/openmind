package desktop

import (
	"fmt"
	"os"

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
