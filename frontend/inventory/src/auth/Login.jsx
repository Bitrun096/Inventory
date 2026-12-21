import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import Loading from '../Components/loading';
import logo from '../assets/ume_logo.png';
import { API_BASE_URL } from '../config/api';
import { LanguageToggle } from '../i18n/LanguageContext';

const MIN_LOADING_MS = 2000;

// Small reusable error banner
function ErrorBox({ message }) {
    if (!message) return null;
    return (
        <div className="animate-fadeUp flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500 px-3 py-2 text-sm text-white">
            <svg
                xmlns="http://www.w3.org/2000/svg"
                className="mt-0.5 h-4 w-4 shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="2"
            >
                <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 9v3.75m0 3.75h.008v.008H12v-.008zM21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
            </svg>
            <span>{message}</span>
        </div>
    );
}

export default function Login() {
    const navigate = useNavigate();
    const { login } = useAuth();

    const [identifier, setIdentifier] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);

    const [loading, setLoading] = useState(false);
    const [initialLoading, setInitialLoading] = useState(true);
    const [error, setError] = useState('');
    const [shake, setShake] = useState(false);

    // Show a brief loading splash when the page first opens
    useEffect(() => {
        const timer = setTimeout(() => setInitialLoading(false), MIN_LOADING_MS);
        return () => clearTimeout(timer);
    }, []);

    const triggerShake = () => {
        setShake(true);
        setTimeout(() => setShake(false), 500);
    };

    const withMinLoading = async (fn) => {
        setError('');
        setLoading(true);
        const minDelay = new Promise((r) => setTimeout(r, MIN_LOADING_MS));
        try {
            await Promise.all([fn(), minDelay]);
            setLoading(false);
        } catch (err) {
            await minDelay;
            setError(err?.message || 'Something went wrong.');
            triggerShake();
            setLoading(false);
        }
    };

    const handlePasswordSubmit = async (e) => {
        e.preventDefault();
        if (loading) return;

        if (!identifier.trim()) {
            setError('Please enter your username or email.');
            triggerShake();
            return;
        }
        if (!password) {
            setError('Please enter your password.');
            triggerShake();
            return;
        }

        await withMinLoading(async () => {
            let res;
            try {
                res = await fetch(`${API_BASE_URL}/api/auth/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ identifier: identifier.trim(), password }),
                });
            } catch {
                throw new Error('Cannot reach server. Please check your connection.');
            }
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data.success === false) {
                throw new Error(
                    data.message || 'Login failed. Please check your credentials.'
                );
            }

            const redirect = login(data);
            navigate(redirect || '/login', { replace: true });
        });
    };

    // Show loading on first open OR during submit
    if (loading || initialLoading) {
        return (
            <div className="min-h-screen bg-[var(--background-color)]">
                <Loading />
            </div>
        );
    }

    return (
        <div className="relative min-h-screen overflow-hidden bg-gradient-to-br from-[var(--second-background-color)] to-[var(--background-color)] text-[var(--text-color)]">
            <div className="absolute right-4 top-4 z-20">
                <LanguageToggle className="bg-[var(--second-background-color)] shadow-lg" />
            </div>
            {/* Blobs */}
            <div className="pointer-events-none absolute inset-0">
                <div className="absolute -top-32 -left-32 h-96 w-96 rounded-full bg-[var(--background-color)] blur-3xl animate-blob" />
                <div className="absolute top-1/3 -right-32 h-96 w-96 rounded-full [var(--second-background-color)] blur-3xl animate-blob [animation-delay:2s]" />
                <div className="absolute bottom-0 left-1/3 h-96 w-96 rounded-full [var(--background-color)] blur-3xl animate-blob [animation-delay:4s]" />
            </div>

            {/* Grid */}
            <div
                className="pointer-events-none absolute inset-0 opacity-[0.07]"
                style={{
                    backgroundImage:
                        'linear-gradient(to right, var(--text-color) 1px, transparent 1px), linear-gradient(to bottom, var(--text-color) 1px, transparent 1px)',
                    backgroundSize: '40px 40px',
                }}
            />

            <div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-10">
                <div className="w-full max-w-md animate-fadeUp">
                    <div className="mb-8 text-center">
                        <div className="mx-auto mb-4 flex h-30 w-30 items-center justify-center rounded-2xl animate-floaty">
                            <img src={logo} alt="Logo" />
                        </div>
                        <h1 className="text-3xl font-bold tracking-tight">UME - Inventory</h1>

                    </div>

                    <div
                        className={`rounded-3xl border border-white/10 bg-white/5 p-8 shadow-2xl backdrop-blur-xl transition ${shake ? 'animate-[shake_0.4s_ease-in-out]' : ''
                            }`}
                    >
                        <p className="text-center mb-5 text-sm ">
                            Sign in to your account
                        </p>

                            <ErrorBox message={error} />

                        <form onSubmit={handlePasswordSubmit} noValidate className="space-y-5 mt-5">
                            <div>
                                <label className="mb-1.5 block text-sm  tracking-wider ">
                                    Username or Email
                                </label>
                                <input
                                    type="text"
                                    value={identifier}
                                    onChange={(e) => {
                                        setIdentifier(e.target.value);
                                        if (error) setError('');
                                    }}
                                    required
                                    autoComplete="username"
                                    placeholder="bunrith or bunrith@example.com"
                                    className="w-full rounded-xl bg-[var(--second-background-color)] px-4 py-3 text-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-[var(--second-background-color)]"
                                />
                            </div>

                            <div>
                                <label className="mb-1.5 block text-sm  tracking-wider ">
                                    Password
                                </label>
                                <div className="relative">
                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        value={password}
                                        onChange={(e) => {
                                            setPassword(e.target.value);
                                            if (error) setError('');
                                        }}
                                        required
                                        autoComplete="current-password"
                                        placeholder="••••••••"
                                        className="w-full rounded-xl bg-[var(--second-background-color)] px-4 py-3 pr-12 text-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-[var(--second-background-color)]"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword((visible) => !visible)}
                                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                                        aria-pressed={showPassword}
                                        className="absolute inset-y-0 right-0 flex items-center px-4 text-sm opacity-70 hover:opacity-100 cursor-pointer transition"
                                    >
                                        {showPassword ? <i className="fa-solid fa-eye-slash"></i> : <i className="fa-solid fa-eye"></i>}
                                    </button>
                                </div>
                            </div>


                            <button
                                type="submit"
                                className="group relative flex w-full items-center justify-center overflow-hidden rounded-xl bg-[var(--second-background-color)] px-4 py-3 transition hover:scale-[1.05] active:scale-[0.99] cursor-pointer"
                            >
                                <span
                                    className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/30 to-transparent transition-transform duration-700 group-hover:translate-x-full"
                                    aria-hidden
                                />
                                <span className="relative">Sign in</span>
                            </button>
                        </form>
                    </div>
                </div>
            </div>
        </div>
    );
}