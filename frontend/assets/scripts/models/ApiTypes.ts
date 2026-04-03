export enum RoomStatus {
    Waiting = 'waiting',
    Playing = 'playing',
    Finished = 'finished',
}

export interface RoomResponse {
    id: number;
    name: string;
    owner_id: number;
    max_players: number;
    current_players: number;
    status: 'waiting' | 'playing' | 'finished';
    created_at: string;
    updated_at: string;
}

export interface LoginRequest {
    code: string;
}

export interface LoginResponse {
    token: string;
}

export interface ErrorResponse {
    error: string;
}

export type RoomEventType = 'player_joined' | 'player_left' | 'room_status_changed' | 'room_closed';

export interface RoomEvent {
    type: RoomEventType;
    timestamp: string;
    data: {
        player_id?: number;
        current_players?: number;
        status?: string;
    };
}

export interface PaginationParams {
    page: number;
    page_size: number;
    status?: string;
}
