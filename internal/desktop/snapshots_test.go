package desktop

import (
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestSnapshotLifecycle(t *testing.T) {
	a := new(App)
	defer a.shares.close()
	network := &net.IPNet{IP: net.IPv4(127, 0, 0, 1), Mask: net.CIDRMask(8, 32)}
	publish := func(path, html string) string {
		t.Helper()
		link, err := a.shares.publish(network, path, html)
		if err != nil {
			t.Fatal(err)
		}
		return link.URL
	}
	client := http.Client{Timeout: 2 * time.Second}
	check := func(method, url string, status int, want string) {
		t.Helper()
		req, err := http.NewRequest(method, url, nil)
		if err != nil {
			t.Fatal(err)
		}
		res, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		body, err := io.ReadAll(res.Body)
		if err != nil || res.StatusCode != status || string(body) != want || res.Header.Get("Cache-Control") != "no-store" {
			t.Fatalf("%v %v %q", err, res.Status, body)
		}
	}
	first := publish("/one/doc.md", "first")
	second := publish("/two/doc.md", "second")
	if first == second || len(a.ListSnapshots()) != 2 {
		t.Fatal("same name collision")
	}
	check("GET", first, 200, "first")
	check("HEAD", first, 200, "")
	check("POST", first, 405, "")
	check("GET", first[:strings.LastIndex(first, "/")+1], 404, "404 page not found\n")
	req := httptest.NewRequest("GET", first, nil)
	req.RemoteAddr = "192.168.1.2:1234"
	response := httptest.NewRecorder()
	a.shares.server.Handler.ServeHTTP(response, req)
	if response.Code != 404 {
		t.Fatal("out-of-subnet request")
	}
	if publish("/one/doc.md", "updated") != first {
		t.Fatal("link changed")
	}
	check("GET", first, 200, "updated")
	a.StopSnapshot(first)
	check("GET", first, 404, "404 page not found\n")
	check("GET", second, 200, "second")
	a.StopSnapshot(second)
	if _, err := client.Get(second); err == nil {
		t.Fatal("listener still active")
	}
	third := publish("/two/doc.md", "again")
	check("GET", third, 200, "again")
	a.shares.close()
	if _, err := client.Get(third); err == nil {
		t.Fatal("shutdown failed")
	}
}

func TestSnapshotLAN(t *testing.T) {
	if os.Getenv("OPENMIND_TEST_LAN") != "1" {
		t.Skip("requires a LAN interface")
	}
	a := new(App)
	defer a.shares.close()
	link, err := a.PublishSnapshot("/test.md", "<p>OpenMind test</p>")
	if err != nil {
		t.Fatal(err)
	}
	client := http.Client{Transport: &http.Transport{}, Timeout: 3 * time.Second}
	res, err := client.Get(link.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(res.Body)
	if err != nil || string(body) != "<p>OpenMind test</p>" {
		t.Fatalf("%v %s", err, body)
	}
}
