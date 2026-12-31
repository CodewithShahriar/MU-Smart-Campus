import { useEffect, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { BookOpen, CalendarDays, Home, KeyRound, LogOut, MapPin, ShieldCheck } from "lucide-react";
import { useData } from "@/lib/data/store";
import { useInitData } from "@/lib/data/useInit";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { StudyDoodleBg } from "@/components/ui/study-doodle-bg";

export function AdminShell({ children }: { children: ReactNode }) {
  const { authChecked, authed, role } = useData();
  const email = useData((state) => state.facultyEmail);
  const logout = useData((state) => state.logout);
  const navigate = useNavigate();
  useInitData();

  useEffect(() => {
    if (!authChecked) return;
    if (!authed) {
      sessionStorage.setItem("mu-login-return-to", "/admin");
      navigate({ to: "/faculty/login" });
    }
    else if (role !== "admin") navigate({ to: "/faculty" });
  }, [authChecked, authed, role, navigate]);

  if (!authChecked || !authed || role !== "admin") return null;
  return (
    <div className="relative min-h-screen bg-background bg-mesh flex flex-col">
      <StudyDoodleBg className="fixed" />
      <header className="relative z-40 border-b border-border/70 bg-card/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-primary shadow-glow"><ShieldCheck className="size-5 text-primary-foreground" /></div>
            <div className="leading-tight"><div className="font-display text-sm font-semibold">Admin Control Panel</div><div className="text-[10px] uppercase tracking-widest text-muted-foreground">MU Smart Campus</div></div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-muted-foreground sm:inline">{email}</span>
            <Link to="/" className="rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted">Portal</Link>
            <ThemeToggle />
            <button onClick={() => { logout(); navigate({ to: "/" }); }} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:border-destructive/40 hover:text-destructive"><LogOut className="size-3.5" /> Sign out</button>
          </div>
        </div>
        <nav className="mx-auto flex w-full max-w-7xl gap-1 overflow-x-auto border-t border-border/60 px-3 py-2 sm:px-6">
          <Link to="/student" className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><Home className="size-3.5" />Student overview</Link>
          <Link to="/student/routine" className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><CalendarDays className="size-3.5" />Routine</Link>
          <Link to="/student/rooms" className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><MapPin className="size-3.5" />Rooms</Link>
          <Link to="/student/course-offer" className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><BookOpen className="size-3.5" />Course offers</Link>
          <Link to="/student/classroom-codes" className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><KeyRound className="size-3.5" />Classroom codes</Link>
        </nav>
      </header>
      <main className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
