export default function Loading() {
    return (
        <>
            <style>{`
                .loading-container {
                    min-height: 100vh;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    background: #ffffff;
                }

                .loading-content {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 20px;
                }

                .loading-icon-wrapper {
                    position: relative;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }

                .loading-spinner {
                    width: 64px;
                    height: 64px;
                    border-radius: 50%;
                    border: 4px solid #b4bfcc;
                    border-top-color: #2352c6;
                    animation: spin 1s linear infinite;
                }

                .loading-icon {
                    position: absolute;
                    width: 40px;
                    height: 40px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border-radius: 50%;
                    background: #2352c6;
                }

                .loading-svg {
                    width: 20px;
                    height: 20px;
                }

                .loading-text {
                    text-align: center;
                }

                .loading-title {
                    margin: 0;
                    font-size: 14px;
                    line-height: 20px;
                    font-weight: 600;
                    color: #1f2937;
                }

                .loading-subtitle {
                    margin: 4px 0 0;
                    font-size: 12px;
                    line-height: 16px;
                    color: #6b7280;
                }

                .loading-dots {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                }

                .loading-dot {
                    width: 6px;
                    height: 6px;
                    border-radius: 50%;
                    background: #2352c6;
                    animation: bounce 1s infinite;
                }

                .dot-1 {
                    animation-delay: -0.3s;
                }

                .dot-2 {
                    animation-delay: -0.15s;
                }

                .dot-3 {
                    animation-delay: 0s;
                }

                @keyframes spin {
                    from {
                        transform: rotate(0deg);
                    }
                    to {
                        transform: rotate(360deg);
                    }
                }

                @keyframes bounce {
                    0%, 100% {
                        transform: translateY(-25%);
                    }
                    50% {
                        transform: translateY(0);
                    }
                }
            `}</style>

            <div className="loading-container">
                <div className="loading-content">
                    {/* Animated logo/icon */}
                    <div className="loading-icon-wrapper">
                        <div className="loading-spinner" />

                        <div className="loading-icon">
                            <svg
                                xmlns="http://www.w3.org/2000/svg"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="white"
                                strokeWidth="2"
                                className="loading-svg"
                            >
                                <ellipse cx="12" cy="5" rx="8" ry="3" />
                                <path d="M4 5v7c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
                                <path d="M4 12v7c0 1.66 3.58 3 8 3s8-1.34 8-3v-7" />
                            </svg>
                        </div>
                    </div>

                    {/* Text */}
                    <div className="loading-text">
                        <p className="loading-title">
                            Loading your data
                        </p>

                        <p className="loading-subtitle">
                            Please wait a moment...
                        </p>
                    </div>

                    {/* Loading dots */}
                    <div className="loading-dots">
                        <span className="loading-dot dot-1" />
                        <span className="loading-dot dot-2" />
                        <span className="loading-dot dot-3" />
                    </div>
                </div>
            </div>
        </>
    );
}