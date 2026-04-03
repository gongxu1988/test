export const ServerConfig = {
    PROD_API_URL: 'https://REPLACE_WITH_CLOUD_DOMAIN.ap-shanghai.run.tcloudbase.com',
    DEV_API_URL: 'http://localhost:8080',

    getApiUrl(): string {
        const wx = (window as any).wx;
        if (wx) {
            return this.PROD_API_URL;
        }
        return this.DEV_API_URL;
    },
} as const;
