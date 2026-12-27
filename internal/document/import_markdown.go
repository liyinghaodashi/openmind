package document

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"openmind/internal/filestore"
	"openmind/internal/markdown"
	"openmind/internal/workspace"
)

func (s *Service) ImportMarkdown(root, parent, source string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.workspace == nil || s.workspace.Root != root {
		return fmt.Errorf("工作区已变化，请重新拖入")
	}
	name := filepath.Base(source)
	if !filepath.IsAbs(source) || !workspace.IsMarkdown(name) {
		return fmt.Errorf("请拖入 Markdown 文件")
	}
	if err := workspace.ValidateName(name); err != nil {
		return err
	}
	dir, err := s.workspace.ResolveDirectory(parent)
	if err != nil {
		return err
	}
	data, _, err := filestore.Read(source, markdown.MaxBytes)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".openmind-import-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(data)
	if err == nil {
		err = tmp.Sync()
	}
	closeErr := tmp.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	err = renameFile(tmp.Name(), filepath.Join(dir, name))
	if errors.Is(err, os.ErrExist) {
		return fmt.Errorf("目标目录已有同名文件或文件夹，未覆盖：%s", name)
	}
	return err
}
