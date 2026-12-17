"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { authService } from "@/services/auth.service";
import { apiErrorMessage } from "@/lib/api-error";
import axios from "axios";
import { PasswordInput } from "@/components/auth/password-input";

export default function ActivateAccountPage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const readToken = useRef(false);
  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(
      () => router.replace("/login?switchAccount=1"),
      1500,
    );
    return () => window.clearTimeout(timer);
  }, [done, router]);
  useEffect(() => {
    const capture = () => {
      if (readToken.current && !window.location.hash) return;
      readToken.current = true;
      const raw =
        new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
      window.history.replaceState(null, "", window.location.pathname);
      // Memory only; also accept an email link opened into this existing tab.
      setToken(raw);
      setPassword("");
      setConfirm("");
      setError("");
      setDone(false);
    };
    capture();
    window.addEventListener("hashchange", capture);
    return () => window.removeEventListener("hashchange", capture);
  }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (!token)
        throw Error(
          "Không có liên kết kích hoạt. Vui lòng mở email mới nhất hoặc yêu cầu chủ nhà gửi lại.",
        );
      if (password !== confirm) throw Error("Mật khẩu xác nhận không khớp.");
      if (
        !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,72}$/.test(password) ||
        new TextEncoder().encode(password).length > 72
      )
        throw Error(
          "Mật khẩu cần 8–72 ký tự, có chữ hoa, chữ thường và chữ số, tối đa 72 byte.",
        );
      await authService.setupPassword(token, password, confirm);
      setToken("");
      setPassword("");
      setConfirm("");
      setDone(true);
    } catch (e) {
      setError(
        e instanceof Error && !axios.isAxiosError(e)
          ? e.message
          : apiErrorMessage(
              e,
              "Không thể thiết lập mật khẩu. Vui lòng thử lại hoặc kiểm tra kết nối.",
            ),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-screen place-items-center bg-background p-4">
      <section className="surface-card w-full max-w-lg space-y-5 p-6 sm:p-8">
        <p className="font-bold text-link">SmartHome AI</p>
        <h1 className="text-2xl font-bold">Thiết lập mật khẩu lần đầu</h1>
        {done ? (
          <>
            <p role="status">
              Đã kích hoạt thông tin đăng nhập. Hãy đăng nhập với vai trò Khách
              thuê để xem hợp đồng chờ xác nhận.
            </p>
            <Link
              href="/login?switchAccount=1"
              className="inline-block rounded-xl bg-primary px-5 py-3 font-semibold text-white"
            >
              Đến trang đăng nhập
            </Link>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Liên kết dùng một lần, có hiệu lực 24 giờ từ khi email được gửi.
              Mật khẩu cần ít nhất 8 ký tự, có chữ hoa, chữ thường và chữ số.
            </p>
            <form onSubmit={submit} className="space-y-4">
              <label className="block space-y-2">
                <span>Mật khẩu mới</span>
                <PasswordInput
                  id="activation-password"
                  aria-label="Mật khẩu mới"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={72}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <label className="block space-y-2">
                <span>Xác nhận mật khẩu</span>
                <PasswordInput
                  id="activation-confirm-password"
                  aria-label="Xác nhận mật khẩu"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={72}
                  required
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </label>
              {error && (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
              <button
                disabled={busy}
                className="w-full rounded-xl bg-primary p-3 font-semibold text-white disabled:opacity-50"
              >
                {busy ? "Đang thiết lập…" : "Thiết lập mật khẩu"}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
