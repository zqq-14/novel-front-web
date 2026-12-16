import request from '../utils/request'
import { getToken } from '@/utils/auth'
export function getAuthorStatus() {
    return request.get('/author/status');
}

export function register(params) {
    return request.post('/author/register', params);
}

export function listBooks(params) {
    return request.get('/author/books', { params });
}

export function publishBook(params) {
    return request.post('/author/book', params);
}

export function listChapters(bookId, params) {
    return request.get(`/author/book/chapters/${bookId}`, { params });
}

export function publishChapter(bookId,params) {
    return request.post(`/author/book/chapter/${bookId}`, params);
}

export function aiGenerate(action,params) {
    const formData = new FormData();
    Object.keys(params).forEach(key => {
        formData.append(key, params[key]);
    });
    return request.post(`/author/ai/${action}`, formData, {
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
        },
        timeout: 60000
    });
}
// 原有的其他接口保持不变


// 解析一条完整的 SSE 事件
function handleSseEvent(event, onChunk) {
    const lines = event.split(/\r?\n/);

    let eventType = 'message';
    const dataLines = [];

    for (const line of lines) {
        if (line.startsWith('event:')) {
            eventType = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).replace(/^ /, ''));
        }
    }

    const data = dataLines.join('\n');

    if (!data) {
        return;
    }

    // 后端发送错误事件时，直接抛出异常
    if (eventType === 'error') {
        throw new Error(data);
    }

    // 正常内容才交给页面展示
    onChunk(data);
}
/**
 * AI流式生成
 */

export async function aiGenerateStream(
    action,
    params,
    signal,
    onChunk
) {
    // 浏览器端请求开始时间
    const requestStart = performance.now();

    let firstChunkTime = null;
    let streamStatus = 'error';

    const timedOnChunk = (data) => {
        // 只记录第一个有效文本片段
        if (firstChunkTime === null && data.length > 0) {
            firstChunkTime = performance.now();

            console.log(
                `[AI性能] 前端TTFT：${(
                    firstChunkTime - requestStart
                ).toFixed(2)} ms`
            );
        }

        onChunk(data);
    };

    try {
        const response = await fetch(
            `${process.env.VUE_APP_BASE_API_URL}/author/ai/${action}`,
            {
                method: 'POST',
                headers: {
                    'Authorization': getToken(),
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(params),
                signal: signal
            }
        );

        if (!response.ok) {
            const message = await response.text();
            throw new Error(message || `请求失败：${response.status}`);
        }

        if (!response.body) {
            throw new Error('浏览器不支持流式读取');
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');

        let buffer = '';

        try {
            // eslint-disable-next-line no-constant-condition
            while (true) {
                const { value, done } = await reader.read();

                buffer += decoder.decode(
                    value || new Uint8Array(),
                    { stream: !done }
                );

                const events = buffer.split(/\r?\n\r?\n/);
                buffer = events.pop() || '';

                for (const event of events) {
                    handleSseEvent(event, timedOnChunk);
                }

                if (done) {
                    break;
                }
            }

            if (buffer.trim()) {
                handleSseEvent(buffer, timedOnChunk);
            }

            streamStatus = 'success';

        } finally {
            reader.releaseLock();
        }

    } catch (error) {
        if (error.name === 'AbortError') {
            streamStatus = 'cancelled';
            return;
        }

        throw error;

    } finally {
        const totalTime = performance.now() - requestStart;

        console.log('[AI性能] 本次请求统计：', {
            接口: action,
            TTFT: firstChunkTime === null
                ? '未收到文本'
                : `${(firstChunkTime - requestStart).toFixed(2)} ms`,
            总耗时: `${totalTime.toFixed(2)} ms`,
            状态: streamStatus
        });
    }
}



export function deleteChapter(id) {
    return request.delete(`/author/book/chapter/${id}`);
}

export function getChapter(id) {
    return request.get(`/author/book/chapter/${id}`);
}

export function updateChapter(id,params) {
    return request.put(`/author/book/chapter/${id}`,params);
}