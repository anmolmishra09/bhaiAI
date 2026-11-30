
"use client";

import { useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";
import Image from "next/image";
import {
  User,
  Plus,
  Send,
  Menu,
  X,
  Sun,
  MessageSquare,
  Copy,
  Check,
  Trash2,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  start(): void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

type Message = {
  role: "user" | "assistant";
  content: string;
};

type Chat = {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
};

const STORAGE_KEY = "bhaiai-conversations-v1";
const LEGACY_STORAGE_KEY = "myai-chat";

function makeChat(): Chat {
  const now = Date.now();
  return {
    id: `${now}-${Math.random().toString(36).slice(2, 9)}`,
    title: "New conversation",
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

function makeTitle(messages: Message[]): string {
  const firstUserMessage = messages.find((message) => message.role === "user")?.content;
  if (!firstUserMessage) return "New conversation";
  const cleaned = firstUserMessage.replace(/\s+/g, " ").trim();
  return cleaned.length > 42 ? `${cleaned.slice(0, 42).trim()}…` : cleaned;
}

export default function Home() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);

  // Restore conversation history (and migrate the previous single-chat format).
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as { chats?: Chat[]; activeChatId?: string };
        const restoredChats = Array.isArray(parsed.chats) ? parsed.chats : [];
        if (restoredChats.length) {
          setChats(restoredChats);
          const chosen = restoredChats.find((chat) => chat.id === parsed.activeChatId) ?? restoredChats[0];
          setActiveChatId(chosen.id);
          setMessages(chosen.messages ?? []);
        } else {
          const fresh = makeChat();
          setChats([fresh]);
          setActiveChatId(fresh.id);
          setMessages([]);
        }
      } else {
        const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
        const oldMessages = legacy ? (JSON.parse(legacy) as Message[]) : [];
        const migrated = makeChat();
        migrated.messages = Array.isArray(oldMessages) ? oldMessages : [];
        migrated.title = makeTitle(migrated.messages);
        setChats([migrated]);
        setActiveChatId(migrated.id);
        setMessages(migrated.messages);
      }
    } catch (error) {
      console.warn("Could not restore conversation history", error);
      const fresh = makeChat();
      setChats([fresh]);
      setActiveChatId(fresh.id);
      setMessages([]);
    }
    setReady(true);
  }, []);

  // Keep the selected conversation updated and persist all chats across refreshes.
  useEffect(() => {
    if (!ready || !activeChatId) return;
    setChats((previous) => {
      const current = previous.find((chat) => chat.id === activeChatId);
      const updated: Chat = {
        ...(current ?? makeChat()),
        id: activeChatId,
        messages,
        title: makeTitle(messages),
        updatedAt: Date.now(),
      };
      const next = current
        ? previous.map((chat) => chat.id === activeChatId ? updated : chat)
        : [updated, ...previous];
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ chats: next, activeChatId }));
      return next;
    });
  }, [messages, activeChatId, ready]);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, loading]);

  function newChat() {
    const fresh = makeChat();
    setChats((previous) => [fresh, ...previous]);
    setActiveChatId(fresh.id);
    setMessages([]);
    setInput("");
    setSidebarOpen(false);
  }

  function openChat(chat: Chat) {
    setActiveChatId(chat.id);
    setMessages(chat.messages ?? []);
    setInput("");
    setSidebarOpen(false);
  }

  function deleteChat(chatId: string) {
    const remaining = chats.filter((chat) => chat.id !== chatId);
    if (chatId === activeChatId) {
      const nextChat = remaining[0] ?? makeChat();
      if (!remaining.length) remaining.push(nextChat);
      setChats(remaining);
      setActiveChatId(nextChat.id);
      setMessages(nextChat.messages ?? []);
      setInput("");
    } else {
      setChats(remaining);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ chats: remaining, activeChatId: chatId === activeChatId ? (remaining[0]?.id ?? null) : activeChatId }));
  }

  async function copyMessage(text: string, index: number) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(index);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      console.error("Copy failed");
    }
  }

  async function sendMessage(e?: React.FormEvent) {
    e?.preventDefault();

    const question = input.trim();

    if (!question || loading) return;

    const updatedMessages: Message[] = [
      ...messages,
      { role: "user", content: question },
    ];

    setMessages(updatedMessages);
    setInput("");
    setLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: updatedMessages,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "AI request failed");
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply,
        },
      ]);
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            error instanceof Error
              ? "Error: " + error.message
              : "Something went wrong.",
        },
      ]);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  const suggestions = [
    {
      icon: "✦",
      title: "Create something",
      description: "Write blogs, emails and content",
    },
    {
      icon: "⌘",
      title: "Build with code",
      description: "Learn programming and development",
    },
    {
      icon: "◈",
      title: "Understand anything",
      description: "Explore complex topics",
    },
    {
      icon: "✧",
      title: "Think creatively",
      description: "Generate ideas and solutions",
    },
  ];

  return (
    <main className="flex h-dvh overflow-hidden bg-[#F0F0F0] text-[#202124]">

      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/30 sm:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-67.5 flex-col border-r border-[#D9D5DA] bg-[#E9E9E9] p-5 transition-transform duration-300 sm:relative sm:translate-x-0 ${
          sidebarOpen
            ? "translate-x-0"
            : "-translate-x-full"
        }`}
      >

      
{/* Logo */}
<div className="mb-9 flex items-center justify-between">
  <div className="flex items-center gap-3">
    <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl">
      <Image
        src="/va.png"
        alt="BhaiAI Logo"
        width={44}
        height={44}
        className="h-full w-full object-contain"
      />
    </div>

    <div>
      <h1 className="text-xl font-bold">
        BhaiAI
      </h1>
      <p className="text-[11px] tracking-wider text-[#686B70]">
        INTELLIGENT ASSISTANT
      </p>
    </div>
  </div>

  <button
    onClick={() => setSidebarOpen(false)}
    className="rounded-lg p-2 hover:bg-[#D9D5DA] sm:hidden"
  >
    <X size={19} />
  </button>
</div>


        {/* New Chat */}
        <button
          onClick={newChat}
          className="flex items-center justify-center gap-2 rounded-xl bg-[#202124] px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-[#414141]"
        >
          <Plus size={18} />
          New conversation
        </button>

        {/* Workspace */}
        <div className="mt-9">
          <p className="mb-3 px-2 text-[11px] font-bold uppercase tracking-[2px] text-[#686B70]">
            Workspace
          </p>

          <div className="flex items-center gap-3 rounded-xl bg-[#D9D5DA] px-3 py-3 text-sm font-semibold">
            <MessageSquare size={17} />
            AI Assistant
          </div>
        </div>

        {/* Chat History */}
        <div className="mt-9 flex-1 overflow-y-auto">
          <div className="mb-4 flex items-center justify-between">
            <p className="px-2 text-[11px] font-bold uppercase tracking-[2px] text-[#686B70]">
              Recent chats
            </p>
          </div>

          {chats.filter((chat) => chat.messages.length > 0).length > 0 ? (
            <div className="space-y-1">
              {[...chats].filter((chat) => chat.messages.length > 0).sort((a, b) => b.updatedAt - a.updatedAt).map((chat) => (
                <div key={chat.id} className={`group flex items-center gap-1 rounded-xl ${chat.id === activeChatId ? "bg-[#D9D5DA]" : "hover:bg-[#D9D5DA]"}`}>
                  <button
                    onClick={() => openChat(chat)}
                    title={chat.title}
                    className="min-w-0 flex-1 truncate rounded-xl px-3 py-3 text-left text-sm text-[#414141]"
                  >
                    <MessageSquare size={15} className="mr-2 inline shrink-0" />
                    {chat.title}
                  </button>
                  <button
                    onClick={() => deleteChat(chat.id)}
                    aria-label={`Delete ${chat.title}`}
                    title="Delete conversation"
                    className="mr-1 rounded-lg p-2 text-[#686B70] opacity-70 hover:bg-white hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="px-3 text-xs text-[#929292]">Your conversations will appear here.</p>
          )}
        </div>

        {/* User Profile */}
        <div className="rounded-xl border border-[#D9D5DA] bg-[#F0F0F0] p-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#AFC1E0] text-lg font-bold">
              B
            </div>

            <div className="flex-1">
              <p className="text-sm font-semibold">
                BhaiAI User
              </p>
              <p className="text-xs text-[#686B70]">
                Personal workspace
              </p>
            </div>
          </div>
        </div>

        <p className="mt-5 text-center text-[10px] tracking-widest text-[#929292]">
          BHAIAI VERSION 2.0
        </p>
      </aside>

      {/* Main Content */}
      <section className="flex min-w-0 flex-1 flex-col">

        {/* Header */}
        <header className="flex h-19 shrink-0 items-center justify-between border-b border-[#D9D5DA] bg-[#F0F0F0] px-4 sm:px-8">

          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl p-2 hover:bg-[#D9D5DA] sm:hidden"
              aria-label="Open sidebar"
            >
              <Menu size={21} />
            </button>

            <div>
              <h2 className="max-w-[55vw] truncate text-sm font-bold sm:max-w-md sm:text-base">
                {chats.find((chat) => chat.id === activeChatId)?.title || "AI Workspace"}
              </h2>

              <p className="mt-1 flex items-center gap-2 text-[11px] text-[#686B70]">
                <span className="h-2 w-2 rounded-full bg-green-600" />
                Assistant ready
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 rounded-full border border-[#D9D5DA] px-3 py-2 text-xs text-[#686B70] sm:flex">
              <Sun size={15} />
              Minimal theme
            </div>

            <button
              onClick={newChat}
              className="flex items-center gap-2 rounded-xl border border-[#D9D5DA] bg-white px-3 py-2.5 text-xs font-semibold transition hover:bg-[#D9D5DA]"
            >
              <Plus size={16} />
              <span className="hidden sm:inline">
                New Chat
              </span>
            </button>
          </div>
        </header>

        {/* Chat Area */}
       
<div className="flex-1 overflow-y-auto px-4 py-7 sm:px-10">

  {messages.length === 0 ? (

    <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-center py-8">

      {/* BhaiAI Logo */}
      <div className="mb-8 flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-lg">
        <Image
          src="/va.png"
          alt="BhaiAI Logo"
          width={64}
          height={64}
          className="h-full w-full object-contain p-1"
        />
      </div>


              <p className="mb-4 text-xs font-bold uppercase tracking-[3px] text-[#686B70]">
                YOUR AI COMPANION
              </p>

              <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">
                Hello, what are
                <span className="block text-[#686B70]">
                  we creating today?
                </span>
              </h1>

              <p className="mt-6 max-w-lg text-sm leading-7 text-[#686B70] sm:text-base">
                Welcome to BhaiAI. A smarter space to
                explore ideas, solve problems, write content
                and bring your imagination to life.
              </p>

              {/* Suggestion Cards */}
              <div className="mt-12 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {suggestions.map((item) => (
                  <button
                    key={item.title}
                    onClick={() => {
                      setInput(item.title + ": ");
                      inputRef.current?.focus();
                    }}
                    className="group rounded-2xl border border-[#D9D5DA] bg-[#F7F7F7] p-5 text-left transition-all duration-300 hover:-translate-y-1 hover:border-[#AFC1E0] hover:bg-[#E7ECF5]"
                  >
                    <div className="mb-5 flex h-10 w-10 items-center justify-center rounded-xl bg-[#AFC1E0] text-xl transition group-hover:bg-[#202124] group-hover:text-white">
                      {item.icon}
                    </div>

                    <h3 className="text-sm font-bold">
                      {item.title}
                    </h3>

                    <p className="mt-2 text-xs text-[#686B70]">
                      {item.description}
                    </p>
                  </button>
                ))}
              </div>

              <div className="mt-12 flex items-center gap-3">
                <div className="h-px flex-1 bg-[#D9D5DA]" />
                <span className="text-[10px] uppercase tracking-[2px] text-[#929292]">
                  Powered by BhaiAI
                </span>
                <div className="h-px flex-1 bg-[#D9D5DA]" />
              </div>
            </div>

          ) : (
<div className="mx-auto max-w-3xl space-y-8">
  {messages.map((message, index) => (
    <div
      key={index}
      className={`flex gap-3 sm:gap-4 ${
        message.role === "user" ? "flex-row-reverse" : ""
      }`}
    >
      {/* Avatar */}
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl ${
          message.role === "user"
            ? "bg-[#AFC1E0] text-[#202124]"
            : "bg-white"
        }`}
      >
        {message.role === "user" ? (
          <User size={19} />
        ) : (
          <Image
            src="/va.png"
            alt="BhaiAI Logo"
            width={40}
            height={40}
            className="h-full w-full object-contain p-1"
          />
        )}
      </div>

      {/* Message */}
      <div
        className={`min-w-0 max-w-[88%] ${
          message.role === "user" ? "text-right" : "text-left"
        }`}
      >
        <p className="mb-2 text-xs font-bold text-[#686B70]">
          {message.role === "user" ? "You" : "BhaiAI"}
        </p>

        <div
          className={`wrap-break-word rounded-2xl p-4 text-sm leading-7 sm:p-5 ${
            message.role === "user"
              ? "whitespace-pre-wrap rounded-tr-sm bg-[#AFC1E0] text-[#202124]"
              : "rounded-tl-sm bg-[#202124] text-[#F0F0F0]"
          }`}
        >
          {message.role === "assistant" ? (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h1: ({ children }) => (
                  <h1 className="mb-4 mt-2 text-2xl font-bold text-white">
                    {children}
                  </h1>
                ),

                h2: ({ children }) => (
                  <h2 className="mb-3 mt-5 border-b border-[#414141] pb-2 text-xl font-bold text-white">
                    {children}
                  </h2>
                ),

                h3: ({ children }) => (
                  <h3 className="mb-2 mt-4 text-lg font-semibold text-white">
                    {children}
                  </h3>
                ),

                p: ({ children }) => (
                  <p className="mb-3 last:mb-0">
                    {children}
                  </p>
                ),

                ul: ({ children }) => (
                  <ul className="mb-4 ml-5 list-disc space-y-2">
                    {children}
                  </ul>
                ),

                ol: ({ children }) => (
                  <ol className="mb-4 ml-5 list-decimal space-y-2">
                    {children}
                  </ol>
                ),

                li: ({ children }) => (
                  <li className="pl-1">
                    {children}
                  </li>
                ),

                strong: ({ children }) => (
                  <strong className="font-bold text-white">
                    {children}
                  </strong>
                ),

                em: ({ children }) => (
                  <em className="italic text-[#D6D6D6]">
                    {children}
                  </em>
                ),

                blockquote: ({ children }) => (
                  <blockquote className="my-4 border-l-4 border-[#AFC1E0] bg-[#34363B] py-2 pl-4 text-[#D0D0D0]">
                    {children}
                  </blockquote>
                ),

                code: ({ children, className }) => (
                  <code
                    className={`rounded bg-[#34363B] px-1.5 py-1 text-[#AFC1E0] ${
                      className || ""
                    }`}
                  >
                    {children}
                  </code>
                ),

                pre: ({ children }) => (
                  <pre className="my-4 overflow-x-auto rounded-xl border border-[#414141] bg-[#151515] p-4 text-xs leading-6 text-[#F0F0F0]">
                    {children}
                  </pre>
                ),

                table: ({ children }) => (
                  <div className="my-4 overflow-x-auto rounded-lg border border-[#414141]">
                    <table className="w-full border-collapse text-left text-xs">
                      {children}
                    </table>
                  </div>
                ),

                th: ({ children }) => (
                  <th className="border-b border-[#414141] bg-[#34363B] px-3 py-2 font-bold">
                    {children}
                  </th>
                ),

                td: ({ children }) => (
                  <td className="border-b border-[#414141] px-3 py-2">
                    {children}
                  </td>
                ),

                hr: () => (
                  <hr className="my-5 border-[#414141]" />
                ),

                a: ({ children, href }) => (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#AFC1E0] underline underline-offset-4 hover:text-white"
                  >
                    {children}
                  </a>
                ),
              }}
            >
              {message.content}
            </ReactMarkdown>
          ) : (
            message.content
          )}
        </div>

        {/* Copy Response */}
        {message.role === "assistant" && (
          <button
            onClick={() => copyMessage(message.content, index)}
            className="mt-2 flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-[#686B70] hover:bg-[#D9D5DA]"
          >
            {copied === index ? (
              <>
                <Check size={14} />
                Copied
              </>
            ) : (
              <>
                <Copy size={14} />
                Copy response
              </>
            )}
          </button>
        )}
      </div>
    </div>
  ))}
  </div>
  )}

  {/* Loading */}
  {loading && (
    <div className="flex items-center gap-3">
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white">
        <Image
          src="/va.png"
          alt="BhaiAI Logo"
          fill
          sizes="40px"
          className="object-contain p-1"
        />
      </div>

      <div className="rounded-xl bg-[#202124] px-4 py-3 text-xs text-[#F0F0F0]">
        BhaiAI is thinking...
        <span className="ml-2 animate-pulse">
          ● ● ●
        </span>
      </div>
    </div>
  )}

  <div ref={chatEndRef} />
</div>

{/* Input */}
<div className="shrink-0 bg-[#F0F0F0] px-3 pb-5 pt-3 sm:px-8 sm:pb-7">
  <div className="mx-auto max-w-3xl">
    <form
      onSubmit={sendMessage}
      className="flex items-end gap-2 rounded-2xl border border-[#D9D5DA] bg-white p-2 shadow-[0_8px_25px_rgba(0,0,0,0.04)] transition focus-within:border-[#AFC1E0] focus-within:ring-2 focus-within:ring-[#AFC1E0]/40"
    >
      <textarea
        ref={inputRef}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            !e.shiftKey &&
            !e.nativeEvent.isComposing
          ) {
            e.preventDefault();
            sendMessage();
          }
        }}
        placeholder="Ask BhaiAI anything..."
        rows={1}
        className="max-h-36 min-h-12 flex-1 resize-none bg-transparent px-3 py-3 text-sm text-[#202124] outline-none placeholder:text-[#929292]"
      />

      <button
        type="submit"
        disabled={!input.trim() || loading}
        className="mb-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#202124] text-white transition hover:bg-[#414141] active:scale-95 disabled:cursor-not-allowed disabled:opacity-30"
        aria-label="Send message"
      >
        <Send size={18} />
      </button>
      <button
  type="button"
  onClick={() => {
    const SpeechRecognition =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert("Your browser does not support voice input.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "hi-IN"; // Hindi voice input
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setInput((prev) =>
        prev ? prev + " " + transcript : transcript
      );
    };

    recognition.start();
  }}
  className="mb-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F0F0F0] text-[#202124] transition hover:bg-[#E2E2E2] active:scale-95"
  aria-label="Speak message"
  title="Speak message"
>
  <Mic size={20} />
</button>
    </form>

    <p className="mt-3 text-center text-[10px] tracking-wide text-[#929292]">
      BhaiAI may make mistakes. Verify important information.
      <span className="hidden sm:inline">
        {" "}· Enter to send · Shift + Enter for new line
      </span>
    </p>
  </div>
</div>
</section>
</main>
);
}
