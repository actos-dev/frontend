"use client";

import { ArrowRight, KeyRound } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface SignInPromptProps {
  icon: ReactNode;
  title: string;
  description: string;
  loginLabel: string;
  registerLabel?: string;
  returnUrl: string;
  testId?: string;
  className?: string;
}

/**
 * Shared signed-out prompt explaining why an account is needed and returning
 * the visitor to `returnUrl` after signing in.
 */
export function SignInPrompt({
  icon,
  title,
  description,
  loginLabel,
  registerLabel,
  returnUrl,
  testId,
  className,
}: SignInPromptProps) {
  const loginHref = /^[a-zA-Z0-9/_-]+$/.test(returnUrl)
    ? `/login?returnUrl=${returnUrl}`
    : `/login?returnUrl=${encodeURIComponent(returnUrl)}`;

  return (
    <div
      data-testid={testId}
      className={cn("py-16 px-4 sm:px-6 max-w-lg mx-auto text-center space-y-6", className)}
    >
      <div className="w-14 h-14 mx-auto rounded-2xl bg-surface-2 border border-border/80 flex items-center justify-center shadow-xs text-primary">
        {icon}
      </div>

      <div className="space-y-2">
        <h1 className="text-xl sm:text-2xl font-bold text-foreground font-serif tracking-tight">
          {title}
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">{description}</p>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
        <Button asChild size="default" className="rounded-xl w-full sm:w-auto px-6">
          <Link href={loginHref}>
            <KeyRound className="w-4 h-4 mr-2" aria-hidden="true" />
            <span>{loginLabel}</span>
          </Link>
        </Button>

        {registerLabel && (
          <Button
            asChild
            variant="outline"
            size="default"
            className="rounded-xl w-full sm:w-auto px-6"
          >
            <Link href="/register">
              <span>{registerLabel}</span>
              <ArrowRight className="w-3.5 h-3.5 ml-1.5" aria-hidden="true" />
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
