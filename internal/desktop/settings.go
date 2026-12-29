package desktop

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

type AppSettings struct {
	ShowFileSearchButton      bool   `json:"showFileSearchButton"`
	ShowNewFolderButton       bool   `json:"showNewFolderButton"`
	ShowNewFileButton         bool   `json:"showNewFileButton"`
	MindNodeMaxWidth          int    `json:"mindNodeMaxWidth"`
	SidebarFontSize           int    `json:"sidebarFontSize"`
	SidebarWidth              int    `json:"sidebarWidth"`
	MindMainNodeMark          bool   `json:"mindMainNodeMark"`
	MindSecondNodeMark        bool   `json:"mindSecondNodeMark"`
	MDWordCount               bool   `json:"mdWordCount"`
	MDCompactWindow           bool   `json:"mdCompactWindow"`
	MDPastePlainText          bool   `json:"mdPastePlainText"`
	MDImageStorage            string `json:"mdImageStorage"`
	ExpandFileNameOnHover     bool   `json:"expandFileNameOnHover"`
	HideFileExtensions        bool   `json:"hideFileExtensions"`
	MindZoomControls          bool   `json:"mindZoomControls"`
	MindCopyTree              bool   `json:"mindCopyTree"`
	MindExportFormat          string `json:"mindExportFormat"`
	MindExportPng             bool   `json:"mindExportPng"`
	SidebarCollapse           bool   `json:"sidebarCollapse"`
	MindOutlineFocus          bool   `json:"mindOutlineFocus"`
	MindOutlineCollapse       bool   `json:"mindOutlineCollapse"`
	MindDoubleClickCreateMain bool   `json:"mindDoubleClickCreateMain"`
	SourceLineNumbers         bool   `json:"sourceLineNumbers"`
	SourceView                bool   `json:"sourceView"`
}

func (a *App) GetSettings() (AppSettings, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.readSettings()
}

func (a *App) readSettings() (AppSettings, error) {
	settings := &AppSettings{MindNodeMaxWidth: 340, SidebarFontSize: 12, SidebarWidth: 244, MindMainNodeMark: true, MindSecondNodeMark: true, MDCompactWindow: true, MDWordCount: true, MDPastePlainText: true, MDImageStorage: "base64", SidebarCollapse: true, MindOutlineFocus: true, MindOutlineCollapse: true, MindDoubleClickCreateMain: true, SourceView: true, SourceLineNumbers: true, MindZoomControls: true, MindCopyTree: true, MindExportPng: true, MindExportFormat: "html"}
	data, err := os.ReadFile(filepath.Join(a.stateDir, "settings.json"))
	if os.IsNotExist(err) {
		return *settings, nil
	}
	if err != nil {
		return AppSettings{}, err
	}
	if err := json.Unmarshal(data, &settings); err != nil {
		return AppSettings{}, fmt.Errorf("读取设置失败：%w", err)
	}
	if settings == nil {
		return AppSettings{}, fmt.Errorf("设置文件必须是 JSON 对象")
	}
	settings.applyDefaults()
	if err := settings.validate(); err != nil {
		return AppSettings{}, err
	}
	return *settings, nil
}

func (settings AppSettings) validate() error {
	if settings.MindNodeMaxWidth < 160 || settings.MindNodeMaxWidth > 1600 {
		return fmt.Errorf("节点最大宽度必须是 160–1600 之间的整数")
	}
	if settings.SidebarFontSize < 10 || settings.SidebarFontSize > 24 {
		return fmt.Errorf("侧边栏字体大小必须是 10–24 之间的整数")
	}
	if settings.SidebarWidth < 180 || settings.SidebarWidth > 480 {
		return fmt.Errorf("侧边栏宽度必须是 180–480 之间的整数")
	}
	if settings.MindExportFormat != "html" && settings.MindExportFormat != "png" {
		return fmt.Errorf("思维导图导出格式无效")
	}
	if settings.MDImageStorage != "base64" && settings.MDImageStorage != "assets" {
		return fmt.Errorf("md 图片存储方式无效")
	}
	return nil
}

func (settings *AppSettings) applyDefaults() {
	if settings.SidebarFontSize == 0 {
		settings.SidebarFontSize = 12
	}
	if settings.SidebarWidth == 0 {
		settings.SidebarWidth = 244
	}
	if settings.MindExportFormat == "" {
		settings.MindExportFormat = "html"
	}
	if settings.MDImageStorage == "" {
		settings.MDImageStorage = "base64"
	}
}

func (a *App) SaveSettings(settings AppSettings) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	settings.applyDefaults()
	if err := settings.validate(); err != nil {
		return err
	}
	data, err := json.Marshal(settings)
	if err != nil {
		return err
	}
	file, err := os.CreateTemp(a.stateDir, "settings-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	if _, err = file.Write(data); err == nil {
		err = file.Sync()
	}
	closeErr := file.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(file.Name(), filepath.Join(a.stateDir, "settings.json"))
}
