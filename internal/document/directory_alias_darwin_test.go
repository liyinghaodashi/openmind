package document

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func makeDirectoryAlias(t *testing.T, directory, alias string) {
	t.Helper()
	const script = `ObjC.import('Foundation')
	function run(argv) {
		const target = $.NSURL.fileURLWithPath(argv[0]);
		const data = target.bookmarkDataWithOptionsIncludingResourceValuesForKeysRelativeToURLError($.NSURLBookmarkCreationSuitableForBookmarkFile, $(), $(), $());
		if (!$.NSURL.writeBookmarkDataToURLOptionsError(data, $.NSURL.fileURLWithPath(argv[1]), 0, $())) throw Error('write alias');
	}`
	if out, err := exec.Command("osascript", "-l", "JavaScript", "-e", script, directory, alias).CombinedOutput(); err != nil {
		t.Fatalf("create Finder alias: %s: %v", out, err)
	}
}

func TestDirectoryAliasOperations(t *testing.T) {
	s, _, _ := setup(t)
	root := s.workspace.Root
	target := t.TempDir()
	makeDirectoryAlias(t, target, filepath.Join(root, "设计文档的替身"))
	makeDirectoryAlias(t, root, filepath.Join(target, "返回"))
	entries, err := s.List("")
	if err != nil || len(entries) != 2 || entries[0].Name != "设计文档的替身" || !entries[0].Alias || !entries[0].Directory {
		t.Fatalf("alias missing: %#v, %v", entries, err)
	}
	alias := entries[0].Path
	if _, err := s.List(alias + "/返回"); err == nil {
		t.Fatal("accepted alias cycle")
	}
	if _, err := s.MoveEntry("a.md", alias); err != nil {
		t.Fatal(err)
	}
	children, err := s.List(alias)
	if err != nil || len(children) != 2 {
		t.Fatalf("alias children: %#v, %v", children, err)
	}
	snap, err := s.Open(alias + "/a.md")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Apply(Edit{Kind: "source", OpID: "alias", Session: snap.Session, Version: snap.Version, Text: "# Saved\n"}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Rename(alias, "入口"); err != nil {
		t.Fatal(err)
	}
	s.trash = func(path string) error {
		if path != filepath.Join(root, "入口") {
			t.Fatalf("trash targeted %s", path)
		}
		return os.Remove(path)
	}
	if err := s.Delete("入口"); err != nil {
		t.Fatal(err)
	}
	if data, err := os.ReadFile(filepath.Join(target, "a.md")); err != nil || string(data) != "# Saved\n" {
		t.Fatalf("target content: %q, %v", data, err)
	}
}
