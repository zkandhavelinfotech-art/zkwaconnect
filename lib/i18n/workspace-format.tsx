"use client"

import { createContext, useContext } from "react"

type WorkspaceFormat = { locale: string; timezone: string; currency: string }
const WorkspaceFormatContext = createContext<WorkspaceFormat>({ locale: "en-IN", timezone: "Asia/Kolkata", currency: "INR" })

export function WorkspaceFormatProvider({ value, children }: { value: WorkspaceFormat; children: React.ReactNode }) {
  return <WorkspaceFormatContext.Provider value={value}>{children}</WorkspaceFormatContext.Provider>
}

export function useWorkspaceFormat() {
  const { locale, timezone, currency } = useContext(WorkspaceFormatContext)
  const number = (value: number, options?: Intl.NumberFormatOptions) => {
    try { return new Intl.NumberFormat(locale, options).format(value) }
    catch { return new Intl.NumberFormat("en-IN", options).format(value) }
  }
  const money = (value: number, currencyOverride?: string) => {
    const selectedCurrency = currencyOverride || currency
    try { return new Intl.NumberFormat(locale, { style: "currency", currency: selectedCurrency, maximumFractionDigits: 2 }).format(value) }
    catch { return `${selectedCurrency} ${number(value, { maximumFractionDigits: 2 })}` }
  }
  const date = (value: Date | string | number, options?: Intl.DateTimeFormatOptions) => {
    try { return new Intl.DateTimeFormat(locale, { timeZone: timezone, ...options }).format(new Date(value)) }
    catch { return new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", ...options }).format(new Date(value)) }
  }
  return {
    locale, timezone, currency,
    number, money, date,
    dateTime: (value: Date | string | number, options?: Intl.DateTimeFormatOptions) => date(value, { dateStyle: "medium", timeStyle: "short", ...options }),
  }
}
