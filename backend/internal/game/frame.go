package game

type FrameData struct {
	FrameID int           `json:"frame_id"`
	Inputs  []PlayerInput `json:"inputs"`
}

type FrameBuffer struct {
	frames []FrameData
	size   int
	head   int
	count  int
}

func NewFrameBuffer(size int) *FrameBuffer {
	return &FrameBuffer{
		frames: make([]FrameData, size),
		size:   size,
	}
}

func (fb *FrameBuffer) Push(frame FrameData) {
	fb.frames[fb.head] = frame
	fb.head = (fb.head + 1) % fb.size
	if fb.count < fb.size {
		fb.count++
	}
}

func (fb *FrameBuffer) GetFramesSince(frameID int) []FrameData {
	if fb.count == 0 {
		return nil
	}

	start := (fb.head - fb.count + fb.size) % fb.size

	var result []FrameData
	for i := 0; i < fb.count; i++ {
		idx := (start + i) % fb.size
		if fb.frames[idx].FrameID >= frameID {
			result = append(result, fb.frames[idx])
		}
	}
	return result
}
