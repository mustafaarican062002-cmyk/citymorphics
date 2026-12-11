// citymorphics-api stores CityMorphics accounts and projects for city.rustapi.cloud.
package main

import (
	"context"
	"errors"
	"flag"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"
)

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func main() {
	backup := flag.String("backup", "", "write a consistent copy of the database to this path and exit")
	flag.Parse()
	// shortcut: hostlab's disk had 7 GB free at launch, so the default cap is 3 GB; raise it once there is room
	capGB, err := strconv.ParseInt(env("CITY_STORAGE_CAP_GB", "3"), 10, 64)
	if err != nil || capGB <= 0 {
		slog.Error("CITY_STORAGE_CAP_GB must be a positive integer")
		os.Exit(1)
	}
	cfg := config{
		Addr:       env("CITY_HTTP_ADDR", "127.0.0.1:8797"),
		DataDir:    env("CITY_DATA_DIR", "data"),
		PublicURL:  strings.TrimRight(env("CITY_PUBLIC_URL", "https://city.rustapi.cloud"), "/"),
		ResendKey:  os.Getenv("CITY_RESEND_KEY"),
		MailFrom:   env("CITY_MAIL_FROM", "CityMorphics <noreply@rustapi.cloud>"),
		StorageCap: capGB << 30,
	}
	cfg.CookieSecure = strings.HasPrefix(cfg.PublicURL, "https://")
	st, err := openStore(cfg.DataDir)
	if err != nil {
		slog.Error("open store", "err", err)
		os.Exit(1)
	}
	if *backup != "" {
		// VACUUM INTO gives a consistent snapshot while the server keeps running.
		if _, err := st.db.Exec(`VACUUM INTO ?`, *backup); err != nil {
			slog.Error("backup", "err", err)
			os.Exit(1)
		}
		return
	}
	var m sender = logMail{}
	if cfg.ResendKey != "" {
		m = resend{key: cfg.ResendKey, from: cfg.MailFrom}
	}
	srv := &http.Server{Addr: cfg.Addr, Handler: newServer(st, cfg, m).routes(), ReadHeaderTimeout: 10 * time.Second}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		<-ctx.Done()
		sctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		srv.Shutdown(sctx)
	}()
	slog.Info("listening", "addr", cfg.Addr, "mail", cfg.ResendKey != "")
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		slog.Error("serve", "err", err)
		os.Exit(1)
	}
	st.db.Close()
}
