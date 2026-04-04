package config

import (
	"log"
	"os"
	"strconv"
	"strings"
)

type Config struct {
	DBHost          string
	DBPort          string
	DBUser          string
	DBPassword      string
	DBName          string
	JWTSecret       string
	ServerPort      string
	WeChatAppID     string
	WeChatAppSecret string
}

func Load() *Config {
	dbHost, dbPort := parseDBAddress()
	cfg := &Config{
		DBHost:          dbHost,
		DBPort:          dbPort,
		DBUser:          getEnvAny("MYSQL_USERNAME", "DB_USER"),
		DBPassword:      getEnvAny("MYSQL_PASSWORD", "DB_PASSWORD"),
		DBName:          getEnv("DB_NAME", "wechat_db"),
		JWTSecret:       os.Getenv("JWT_SECRET"),
		ServerPort:      getEnv("SERVER_PORT", "8080"),
		WeChatAppID:     os.Getenv("WECHAT_APP_ID"),
		WeChatAppSecret: os.Getenv("WECHAT_APP_SECRET"),
	}
	cfg.validate()
	return cfg
}

// parseDBAddress supports WeChat cloud MYSQL_ADDRESS (host:port) format
// with fallback to separate DB_HOST / DB_PORT env vars.
func parseDBAddress() (host, port string) {
	if addr := os.Getenv("MYSQL_ADDRESS"); addr != "" {
		parts := strings.SplitN(addr, ":", 2)
		host = parts[0]
		if len(parts) == 2 && parts[1] != "" {
			port = parts[1]
		} else {
			port = "3306"
		}
		return
	}
	host = os.Getenv("DB_HOST")
	port = getEnv("DB_PORT", "3306")
	return
}

// getEnvAny returns the first non-empty env var value from the given keys.
func getEnvAny(keys ...string) string {
	for _, k := range keys {
		if v := os.Getenv(k); v != "" {
			return v
		}
	}
	return ""
}

func (c *Config) validate() {
	required := map[string]string{
		"DBHost (MYSQL_ADDRESS or DB_HOST)":          c.DBHost,
		"DBUser (MYSQL_USERNAME or DB_USER)":         c.DBUser,
		"DBPassword (MYSQL_PASSWORD or DB_PASSWORD)": c.DBPassword,
		"JWTSecret (JWT_SECRET)":                     c.JWTSecret,
		"WeChatAppID (WECHAT_APP_ID)":                c.WeChatAppID,
		"WeChatAppSecret (WECHAT_APP_SECRET)":        c.WeChatAppSecret,
	}
	for name, val := range required {
		if val == "" {
			log.Fatalf("required config missing: %s", name)
		}
	}
}

func getEnv(key, defaultVal string) string {
	if value, exists := os.LookupEnv(key); exists {
		return value
	}
	return defaultVal
}

func getEnvInt(key string, defaultVal int) int {
	if value, exists := os.LookupEnv(key); exists {
		if intVal, err := strconv.Atoi(value); err == nil {
			return intVal
		}
	}
	return defaultVal
}
