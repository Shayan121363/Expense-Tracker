import axios from 'axios';
import {
    mockUser,
    mockCategories,
    mockTransactions,
    mockBudgets,
    mockDashboardSummary,
    mockMonthlyTrend,
    mockCategoryBreakdown,
    mockInsights,
    mockInsightGenerators,
    mockBudgetAnalyses,
    mockTransactionAnalysis,
} from '../utils/mockData.js';

const API_URL =
    import.meta.env.VITE_API_URL ||
    (import.meta.env.PROD ? '/api' : 'http://localhost:8000/api');

const realAxios = axios.create({
    baseURL: API_URL,
    timeout: 5000,
});

realAxios.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token && token !== 'mock-token') {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

// Mock Fallback Helpers
let nextId = 2000;
const newId = () => nextId++;

const filterTransactions = (params = {}) => {
    let result = [...mockTransactions];
    if (params.search) {
        const q = String(params.search).toLowerCase();
        result = result.filter(
            (t) =>
                (t.description || '').toLowerCase().includes(q) ||
                (t.notes || '').toLowerCase().includes(q)
        );
    }
    if (params.categoryId) {
        result = result.filter((t) => String(t.category_id) === String(params.categoryId));
    }
    if (params.type) {
        result = result.filter((t) => t.type === params.type);
    }
    const limit = parseInt(params.limit, 10) || 50;
    return result.slice(0, limit);
};

const generateMockInsight = (type) => ({
    id: newId(),
    insight_type: type || 'monthly_summary',
    period_start: null,
    period_end: null,
    content_json: mockInsightGenerators[type] || mockInsightGenerators.monthly_summary,
    created_at: new Date().toISOString(),
});

const mockFallback = {
    get: async (url, config = {}) => {
        const params = config.params || {};
        if (url === '/auth/me') return { data: mockUser };
        if (url === '/categories') return { data: mockCategories };
        if (url === '/transactions') return { data: filterTransactions(params) };
        if (url === '/budgets') return { data: mockBudgets };
        if (url === '/dashboard/summary') return { data: mockDashboardSummary };
        if (url === '/dashboard/monthly-trend') return { data: mockMonthlyTrend };
        if (url === '/dashboard/category-breakdown') return { data: mockCategoryBreakdown };
        if (url === '/insights') return { data: mockInsights };

        const txnIdMatch = url.match(/^\/transactions\/(\d+)$/);
        if (txnIdMatch) {
            const txn = mockTransactions.find((t) => t.id === parseInt(txnIdMatch[1], 10));
            return { data: txn || null };
        }
        return { data: null };
    },

    post: async (url, body = {}) => {
        if (url === '/auth/login') {
            const token = 'mock-token';
            localStorage.setItem('token', token);
            return {
                data: {
                    user: { ...mockUser, email: body.email || mockUser.email },
                    token,
                },
            };
        }
        if (url === '/auth/register') {
            const token = 'mock-token';
            localStorage.setItem('token', token);
            return {
                data: {
                    user: {
                        id: newId(),
                        name: body.name || mockUser.name,
                        email: body.email || mockUser.email,
                        currency: body.currency || 'USD',
                    },
                    token,
                },
            };
        }
        if (url === '/transactions') return { data: { id: newId(), ...body } };
        if (url === '/categories') return { data: { id: newId(), is_default: false, ...body } };
        if (url === '/budgets') return { data: { id: newId(), ...body } };
        if (url === '/insights/generate') return { data: generateMockInsight(body.type) };
        if (url === '/transactions/analyze') return { data: mockTransactionAnalysis };
        if (url === '/budgets/analyze') return { data: { analyses: mockBudgetAnalyses } };

        return { data: null };
    },

    put: async (url, body = {}) => {
        const idMatch = url.match(/\/(\d+)$/);
        const id = idMatch ? parseInt(idMatch[1], 10) : newId();
        return { data: { id, ...body } };
    },

    delete: async () => {
        return { data: { message: 'Deleted' } };
    },
};

const api = {
    get: async (url, config) => {
        try {
            return await realAxios.get(url, config);
        } catch (err) {
            if (!err.response || err.code === 'ERR_NETWORK' || err.code === 'ECONNREFUSED') {
                return mockFallback.get(url, config);
            }
            throw err;
        }
    },
    post: async (url, body, config) => {
        try {
            return await realAxios.post(url, body, config);
        } catch (err) {
            if (!err.response || err.code === 'ERR_NETWORK' || err.code === 'ECONNREFUSED') {
                return mockFallback.post(url, body);
            }
            throw err;
        }
    },
    put: async (url, body, config) => {
        try {
            return await realAxios.put(url, body, config);
        } catch (err) {
            if (!err.response || err.code === 'ERR_NETWORK' || err.code === 'ECONNREFUSED') {
                return mockFallback.put(url, body);
            }
            throw err;
        }
    },
    delete: async (url, config) => {
        try {
            return await realAxios.delete(url, config);
        } catch (err) {
            if (!err.response || err.code === 'ERR_NETWORK' || err.code === 'ECONNREFUSED') {
                return mockFallback.delete(url, config);
            }
            throw err;
        }
    },
};

export default api;
