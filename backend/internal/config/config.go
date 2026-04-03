package config

import (
	"os"
	"strconv"
)

type Config struct {
	DBHost     string
	DBPort     string
	DBUser     string
	DBPassword string
	DBName     string
	JWTSecret  string
	ServerPort string
	WeChatAppID string
	WeChatAppSecret string
}

func Load() *Config {
	return &Config{
		DBHost:     getEnv("DB_HOST", "prod-2g7hirs35f17b2dc"),
		DBPort:     getEnv("DB_PORT", "3306"),
		DBUser:     getEnv("DB_USER", "root"),
		DBPassword: getEnv("DB_PASSWORD", "rhAR2ddT"),
		DBName:     getEnv("DB_NAME", "wechat_db"),
		JWTSecret:  getEnv("JWT_SECRET", "your-secret-key"),
		ServerPort: getEnv("SERVER_PORT", "8080"),
		WeChatAppID: getEnv("WECHAT_APP_ID", "wxc85d07ba364deca1"),
		WeChatAppSecret: getEnv("WECHAT_APP_SECRET", ""),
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
