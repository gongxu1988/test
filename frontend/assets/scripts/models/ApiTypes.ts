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
    user_id: number;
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

// === Phase 04: 游戏消息类型 ===

export type GameEventType =
    | 'game_start'
    | 'game_countdown'
    | 'frame_input'
    | 'frame_data'
    | 'player_dead'
    | 'game_over'
    | 'game_result';

export interface PlayerInput {
    frame_id: number;
    player_id: number;
    move_x: number;
    move_y: number;
    actions: string[];
}

export interface FrameData {
    frame_id: number;
    inputs: PlayerInput[];
}

export interface GameStartData {
    seed: number;
    players: Array<{
        id: number;
        spawn_x: number;
        spawn_y: number;
    }>;
    map_width: number;
    map_height: number;
}

export interface GameCountdownData {
    count: number;
}

export interface PlayerDeadData {
    player_id: number;
    killer_id: number;
    frame_id: number;
}

export interface GameOverData {
    reason: 'last_survivor' | 'timeout';
    frame_id: number;
}

export interface PlayerResultData {
    player_id: number;
    rank: number;
    damage_dealt: number;
    damage_taken: number;
    survival_time: number;
    kills: number;
}

export interface GameResultData {
    winner_id: number | null;
    players: PlayerResultData[];
}

export interface GameEvent {
    type: GameEventType;
    timestamp: string;
    data: GameStartData | GameCountdownData | FrameData | PlayerDeadData | GameOverData | GameResultData;
}
