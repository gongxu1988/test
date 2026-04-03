export class TimeUtil {
    static formatRelativeTime(isoString: string): string {
        const now = Date.now();
        const target = new Date(isoString).getTime();
        const diffMs = now - target;
        const diffSec = Math.floor(diffMs / 1000);
        const diffMin = Math.floor(diffSec / 60);
        const diffHour = Math.floor(diffMin / 60);
        const diffDay = Math.floor(diffHour / 24);

        if (diffSec < 60) return '刚刚';
        if (diffMin < 60) return `${diffMin}分钟前`;
        if (diffHour < 24) return `${diffHour}小时前`;
        if (diffDay < 30) return `${diffDay}天前`;
        return new Date(isoString).toLocaleDateString('zh-CN');
    }
}
