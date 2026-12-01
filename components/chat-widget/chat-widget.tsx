'use client';

import {
  FormEvent,
  KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useChat } from '@ai-sdk/react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  Maximize2,
  MessageCircle,
  Minimize2,
  RotateCcw,
  SendHorizontal,
  Square,
  X,
} from 'lucide-react';

import { useNotification } from '@/components/notification-hook/notification-hook';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth/useAuth';
import { cn } from '@/lib/utils';

interface RefundUpdateItem {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  refundStatus: string;
  refundRequestId: string | null;
  amount: number;
  currency: string;
  rejectionNote: string;
  refundedAt: string | null;
  updatedAt: string | null;
}

const RECENT_REFUND_WINDOW_MS = 24 * 60 * 60 * 1000;

const QUICK_PROMPTS = [
  'What categories do you have?',
  'Show me available audio products',
  'What is the delivery timeframe?',
];

const getErrorMessage = (error: Error): string => {
  try {
    const parsed = JSON.parse(error.message) as { error?: string };

    if (parsed?.error) return parsed.error;
  } catch {
    // Fall back to sanitized message check below.
  }

  const raw = (error.message || '').toLowerCase();

  if (
    raw.includes('<!doctype') ||
    raw.includes('<html') ||
    raw.includes('failed to fetch') ||
    raw.includes('network')
  ) {
    return 'Unable to connect right now. Please check your connection and try again.';
  }

  return (
    error.message ||
    'We could not process your request right now. Please try again.'
  );
};

export const ChatWidget = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [input, setInput] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasPendingRefund, setHasPendingRefund] = useState(false);

  const { user } = useAuth();
  const showNotification = useNotification();
  const queryClient = useQueryClient();

  const launcherRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const seenNotificationsRef = useRef<Set<string>>(new Set());
  const prevStatusRef = useRef<string>('ready');

  const {
    messages,
    sendMessage,
    regenerate,
    status,
    error,
    stop,
    setMessages,
    clearError,
  } = useChat();

  const storageKey = user?.id ? `ecom_refund_seen_${user.id}` : null;

  useEffect(() => {
    seenNotificationsRef.current = new Set();
    if (!storageKey || typeof window === 'undefined') return;

    try {
      const raw = window.localStorage.getItem(storageKey);

      if (raw) {
        const parsed = JSON.parse(raw) as unknown;

        if (Array.isArray(parsed)) {
          seenNotificationsRef.current = new Set(
            parsed.filter((v): v is string => typeof v === 'string'),
          );
        }
      }
    } catch {
      // Ignore malformed localStorage state.
    }
  }, [storageKey]);

  const checkRefundUpdates = useCallback(async () => {
    if (!user?.id) return;

    try {
      const res = await fetch('/api/refunds/updates', {
        credentials: 'include',
        cache: 'no-store',
      });

      if (!res.ok) return;

      const data = (await res.json()) as {
        authenticated?: boolean;
        updates?: RefundUpdateItem[];
      };

      const updates = Array.isArray(data.updates) ? data.updates : [];

      const pendingExists = updates.some(
        (u) => u.refundStatus === 'pending_approval',
      );
      setHasPendingRefund(pendingExists);

      const newMessages: Array<{
        id: string;
        role: 'assistant';
        parts: Array<{ type: 'text'; text: string }>;
      }> = [];
      let shouldInvalidateOrders = false;

      for (const item of updates) {
        if (
          item.refundStatus !== 'refunded' &&
          item.refundStatus !== 'rejected'
        ) {
          continue;
        }

        const timestamp = item.refundedAt || item.updatedAt;
        const parsedTime = timestamp ? Date.parse(timestamp) : NaN;

        if (
          !Number.isNaN(parsedTime) &&
          Date.now() - parsedTime > RECENT_REFUND_WINDOW_MS
        ) {
          continue;
        }

        const dedupeKey = `${item.orderNumber}:${item.refundStatus}:${
          item.refundRequestId ?? timestamp ?? ''
        }`;

        if (seenNotificationsRef.current.has(dedupeKey)) {
          continue;
        }

        seenNotificationsRef.current.add(dedupeKey);
        shouldInvalidateOrders = true;

        const formattedAmount = `$${Number(item.amount || 0).toFixed(2)}`;

        const refPart = item.refundRequestId
          ? ` (${item.refundRequestId})`
          : '';

        const chatText =
          item.refundStatus === 'refunded'
            ? `Refund Update: Good news! Your refund request${refPart} for order ${item.orderNumber} (${formattedAmount}) has been approved by our team. Your order status is now Refunded.`
            : `Refund Update: Your refund request${refPart} for order ${
                item.orderNumber
              } was declined by our team.${
                item.rejectionNote ? ` Note: ${item.rejectionNote}` : ''
              }`;

        newMessages.push({
          id: `refund-update-${item.orderNumber}-${
            item.refundStatus
          }-${Date.now()}`,
          role: 'assistant',
          parts: [{ type: 'text', text: chatText }],
        });

        showNotification(
          item.refundStatus === 'refunded'
            ? `Refund approved for ${item.orderNumber} (${formattedAmount}).`
            : `Refund request for ${item.orderNumber} was declined.`,
          item.refundStatus === 'refunded' ? 'success' : 'error',
        );
      }

      if (newMessages.length > 0) {
        if (storageKey && typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(
              storageKey,
              JSON.stringify(
                Array.from(seenNotificationsRef.current).slice(-50),
              ),
            );
          } catch {
            // Ignore localStorage quota errors.
          }
        }

        setMessages((prev) => [...prev, ...newMessages]);

        if (!isOpen) {
          setUnreadCount((count) => count + newMessages.length);
        }
      }

      if (shouldInvalidateOrders) {
        void queryClient.invalidateQueries({ queryKey: ['orders'] });
      }
    } catch {
      // Polling failures are transient; retry on next interval.
    }
  }, [
    isOpen,
    queryClient,
    setMessages,
    showNotification,
    storageKey,
    user?.id,
  ]);

  useEffect(() => {
    if (!user?.id) {
      setHasPendingRefund(false);
      setUnreadCount(0);

      return;
    }

    void checkRefundUpdates();

    const intervalMs = hasPendingRefund || isOpen ? 4000 : 15000;

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkRefundUpdates();
      }
    }, intervalMs);

    const handleFocusOrVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkRefundUpdates();
      }
    };

    window.addEventListener('focus', handleFocusOrVisibility);
    document.addEventListener('visibilitychange', handleFocusOrVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
    };
  }, [checkRefundUpdates, hasPendingRefund, isOpen, user?.id]);

  useEffect(() => {
    if (prevStatusRef.current !== 'ready' && status === 'ready' && user?.id) {
      void checkRefundUpdates();
    }
    prevStatusRef.current = status;
  }, [checkRefundUpdates, status, user?.id]);

  useEffect(() => {
    if (isOpen && unreadCount > 0) {
      setUnreadCount(0);
    }
  }, [isOpen, unreadCount]);

  const isBusy = status === 'submitted' || status === 'streaming';
  const lastMessage = messages[messages.length - 1];

  const hasAssistantText =
    lastMessage?.role === 'assistant' &&
    lastMessage.parts.some(
      (part) => part.type === 'text' && part.text.trim().length > 0,
    );

  const showTypingIndicator = isBusy && !hasAssistantText;

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen, isFullscreen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, status]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;

      if (isFullscreen) {
        setIsFullscreen(false);
      } else {
        setIsOpen(false);
        launcherRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isFullscreen]);

  const handleClose = () => {
    setIsOpen(false);
    setIsFullscreen(false);
    launcherRef.current?.focus();
  };

  const handleSendText = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isBusy) return;

    if (error) {
      clearError();
    }

    setInput('');
    await sendMessage({ text: trimmed });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await handleSendText(input);
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (isFullscreen) {
        setIsFullscreen(false);
      } else {
        handleClose();
      }
    }
  };

  const handleClear = () => {
    if (isBusy) {
      stop();
    }
    clearError();
    setMessages([]);
    inputRef.current?.focus();
  };

  if (!isOpen) {
    return (
      <div className="fixed bottom-5 right-5 z-[10000]">
        <Button
          ref={launcherRef}
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open AI support chat"
          aria-expanded={false}
          className="relative h-14 w-14 rounded-full bg-primary text-white shadow-xl hover:bg-primary/90 hover:scale-105 transition-transform duration-200 motion-reduce:transition-none"
        >
          <MessageCircle className="h-6 w-6" aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              aria-label={`${unreadCount} unread refund notification`}
              className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-500 px-1 text-[11px] font-bold text-white ring-2 ring-white"
            >
              {unreadCount}
            </span>
          )}
        </Button>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-labelledby="support-chat-title"
      aria-modal={isFullscreen}
      className={cn(
        'fixed z-[10000] flex flex-col bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 overflow-hidden overscroll-contain transition-all duration-200 motion-reduce:transition-none',
        isFullscreen
          ? 'inset-0 w-screen h-[100dvh] rounded-none shadow-none'
          : 'bottom-5 right-5 w-[calc(100vw-2rem)] sm:w-[390px] h-[min(560px,calc(100dvh-2.5rem))] rounded-2xl shadow-2xl',
      )}
    >
      {/* Messenger-style header */}
      <div className="bg-primary text-white px-4 py-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20">
            <Bot className="h-5 w-5" aria-hidden="true" />
            <span
              className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-300 ring-2 ring-primary"
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <h2
              id="support-chat-title"
              className="text-sm font-semibold font-poppins truncate"
            >
              e-com Support
            </h2>
            <p className="text-xs text-white/85 font-noto truncate">
              {isBusy ? 'Typing...' : 'AI Assistant • Online'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleClear}
              aria-label="Clear chat conversation"
              title="Clear chat"
              className="h-8 w-8 text-white hover:bg-white/20 hover:text-white"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setIsFullscreen((prev) => !prev)}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Open fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="h-8 w-8 text-white hover:bg-white/20 hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleClose}
            aria-label="Close support chat"
            title="Close"
            className="h-8 w-8 text-white hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Scrollable conversation area */}
      <div className="flex-1 overflow-y-auto overscroll-contain bg-gray-50 dark:bg-gray-950 px-4 py-4">
        <div
          className={cn(
            'flex flex-col gap-3',
            isFullscreen && 'max-w-3xl mx-auto w-full',
          )}
        >
          {messages.length === 0 && (
            <div className="space-y-4 py-2">
              <div className="flex items-start gap-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary mt-0.5">
                  <Bot className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="rounded-2xl rounded-tl-sm bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 px-3.5 py-2.5 text-sm text-gray-800 dark:text-gray-100 shadow-sm font-noto leading-relaxed">
                  Welcome to e-com! Ask me about products, categories, prices,
                  or your order status when signed in.
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pl-9">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleSendText(prompt)}
                    className="text-xs font-noto rounded-full border border-primary/40 bg-white dark:bg-gray-800 px-3 py-1.5 text-primary hover:bg-primary/10 transition-colors text-left"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((message) => {
            const isUser = message.role === 'user';

            const textContent = message.parts
              .map((part) => (part.type === 'text' ? part.text : ''))
              .join('');

            if (!textContent) return null;

            return (
              <div
                key={message.id}
                className={cn(
                  'flex items-end gap-2',
                  isUser ? 'justify-end' : 'justify-start',
                )}
              >
                {!isUser && (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                    <Bot className="h-4 w-4" aria-hidden="true" />
                  </div>
                )}
                <div
                  className={cn(
                    'rounded-2xl px-3.5 py-2.5 text-sm font-noto whitespace-pre-wrap break-words shadow-sm',
                    isFullscreen ? 'max-w-[75%]' : 'max-w-[82%]',
                    isUser
                      ? 'bg-primary text-white rounded-br-sm'
                      : 'bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 border border-gray-100 dark:border-gray-700 rounded-bl-sm',
                  )}
                >
                  {textContent}
                </div>
              </div>
            );
          })}

          {showTypingIndicator && (
            <div className="flex items-end gap-2 justify-start">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                <Bot className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="rounded-2xl rounded-bl-sm bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 px-4 py-3 shadow-sm">
                <div className="flex items-center gap-1" aria-label="Thinking">
                  <span className="h-1.5 w-1.5 rounded-full bg-gray-400 animate-bounce [animation-delay:-0.3s]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-gray-400 animate-bounce [animation-delay:-0.15s]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-gray-400 animate-bounce" />
                </div>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 dark:border-red-800 px-3 py-2.5 text-xs text-red-700 dark:text-red-300 font-noto flex items-center justify-between gap-2"
            >
              <span>{getErrorMessage(error)}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  clearError();
                  void regenerate();
                }}
                className="h-7 px-2.5 text-xs border-red-300 text-red-700 hover:bg-red-100 shrink-0"
              >
                Retry
              </Button>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 shrink-0"
      >
        <div
          className={cn(
            'flex items-center gap-2',
            isFullscreen && 'max-w-3xl mx-auto w-full',
          )}
        >
          <label htmlFor="support-chat-input" className="sr-only">
            Message e-com Support
          </label>
          <Input
            id="support-chat-input"
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Write a message..."
            disabled={isBusy}
            autoComplete="off"
            className="flex-1 rounded-full bg-gray-100 dark:bg-gray-800 border-transparent focus-visible:ring-primary font-noto text-sm px-4"
          />
          {isBusy ? (
            <Button
              type="button"
              size="icon"
              variant="outline"
              onClick={() => stop()}
              aria-label="Stop generating response"
              title="Stop"
              className="h-9 w-9 shrink-0 rounded-full"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              disabled={!input.trim()}
              aria-label="Send message"
              title="Send"
              className="h-9 w-9 shrink-0 rounded-full bg-primary text-white hover:bg-primary/90 disabled:opacity-50"
            >
              <SendHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </form>
    </div>
  );
};

export default ChatWidget;
