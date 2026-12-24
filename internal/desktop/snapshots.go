package desktop

import (
	"crypto/rand"
	"errors"
	"io"
	"net"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"
)

type SnapshotLink struct {
	Path string `json:"path"`
	URL  string `json:"url"`
}

type publishedSnapshot struct {
	SnapshotLink
	route, html string
}

type snapshotServer struct {
	mu     sync.Mutex
	server *http.Server
	pages  []publishedSnapshot
	closed bool
}

func lanAddress() (*net.IPNet, error) {
	devices, err := net.Interfaces()
	if err != nil {
		return nil, err
	}
	for _, device := range devices {
		if device.Flags&net.FlagUp == 0 || !strings.HasPrefix(device.Name, "en") {
			continue
		}
		addresses, err := device.Addrs()
		if err != nil {
			continue
		}
		for _, addr := range addresses {
			if ip, ok := addr.(*net.IPNet); ok && ip.IP.To4() != nil && ip.IP.IsPrivate() {
				return ip, nil
			}
		}
	}
	return nil, errors.New("未找到局域网 IPv4 地址，请连接 Wi-Fi 或以太网后重试。")
}

func (a *App) PublishSnapshot(path, html string) (SnapshotLink, error) {
	addr, err := lanAddress()
	if err != nil {
		return SnapshotLink{}, err
	}
	return a.shares.publish(addr, path, html)
}

func (s *snapshotServer) publish(addr *net.IPNet, path, html string) (SnapshotLink, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed || path == "" || html == "" {
		return SnapshotLink{}, errors.New("无法发布文档快照。")
	}
	host := addr.IP.String()
	if s.server != nil && !strings.HasPrefix(s.server.Addr, host+":") {
		return SnapshotLink{}, errors.New("网络地址已改变，请先停止原有代理。")
	}
	for i, p := range s.pages {
		if p.Path == path {
			s.pages[i].html = html
			return p.SnapshotLink, nil
		}
	}
	if s.server == nil {
		ln, err := net.Listen("tcp4", net.JoinHostPort(host, "0"))
		if err != nil {
			return SnapshotLink{}, err
		}
		address := ln.Addr().String()
		s.server = &http.Server{Addr: address, ReadTimeout: 5 * time.Second, WriteTimeout: 60 * time.Second, IdleTimeout: 30 * time.Second,
			Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				client, _, _ := net.SplitHostPort(r.RemoteAddr)
				if r.Host != address || !addr.Contains(net.ParseIP(client)) {
					http.NotFound(w, r)
					return
				}
				s.serve(w, r)
			})}
		go s.server.Serve(ln)
	}
	route := "/" + rand.Text()
	link := SnapshotLink{Path: path, URL: "http://" + s.server.Addr + route}
	s.pages = append(s.pages, publishedSnapshot{link, route, html})
	return link, nil
}

func (s *snapshotServer) serve(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	s.mu.Lock()
	var html string
	for _, p := range s.pages {
		if p.route == r.URL.Path {
			html = p.html
			break
		}
	}
	s.mu.Unlock()
	if html == "" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: https: http:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
	io.WriteString(w, html)
}

func (a *App) ListSnapshots() []SnapshotLink {
	s := &a.shares
	s.mu.Lock()
	defer s.mu.Unlock()
	links := make([]SnapshotLink, len(s.pages))
	for i, p := range s.pages {
		links[i] = p.SnapshotLink
	}
	return links
}

func (a *App) StopSnapshot(url string) {
	s := &a.shares
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pages = slices.DeleteFunc(s.pages, func(p publishedSnapshot) bool { return p.URL == url })
	if len(s.pages) == 0 {
		s.stop()
	}
}

func (s *snapshotServer) stop() {
	if s.server != nil {
		s.server.Close()
		s.server = nil
	}
	s.pages = nil
}

func (s *snapshotServer) close() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.closed = true
	s.stop()
}
