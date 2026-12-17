"use client"

import { createContext, useContext } from "react"

type WorkspaceFormat = { locale: string; timezone: string; currency: string }
const WorkspaceFormatContext = createContext<WorkspaceFormat>({ locale: "en-IN", timezone: "Asia/Kolkata", currency: "INR" })

export function WorkspaceFormatProvider({ value, children }: { value: WorkspaceFormat; children: React.ReactNode }) {
  return <WorkspaceFormatContext.Provider value={value}>{children}</WorkspaceFormatContext.Provider>
}

export function useWorkspaceFormat() {
  const { locale, timezone, currency } = useContext(WorkspaceFormatContext)
  return {
    locale, timezone, currency,
    number: (value: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale, options).format(value),
    money: (value: number, currencyOverride?: string) => new Intl.NumberFormat(locale, { style: "currency", currency: currencyOverride || currency, maximumFractionDigits: 2 }).format(value),
    date: (value: Date | string | number, options?: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: timezone, ...options }).format(new Date(value)),
    dateTime: (value: Date | string | number, options?: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: timezone, dateStyle: "medium", timeStyle: "short", ...options }).format(new Date(value)),
  }
}
