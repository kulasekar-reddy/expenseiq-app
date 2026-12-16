import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'
import { useId } from 'react'

// The shared building blocks. Use these on every page, and add to them, so pages look alike.

const buttonLook = {
  primary: 'bg-primary text-on-primary hover:opacity-90',
  secondary: 'border border-border bg-surface text-text hover:bg-background',
  danger: 'bg-danger text-white hover:opacity-90',
}

export function Button({ look = 'primary', className = '', ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof buttonLook }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-control px-4 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${buttonLook[look]} ${className}`}
      {...props}
    />
  )
}

const control = 'min-h-10 w-full rounded-control border border-border bg-surface px-3 text-sm aria-invalid:border-danger'

function Labelled({ label, error, id, children }:
  { label: string; error?: string; id: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      {children}
      {error && <p id={`${id}-error`} role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  )
}

export function Field({ label, error, ...props }:
  InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  const id = useId()
  return (
    <Labelled label={label} error={error} id={id}>
      <input id={id} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
        className={control} {...props} />
    </Labelled>
  )
}

export function SelectField({ label, error, children, ...props }:
  SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string }) {
  const id = useId()
  return (
    <Labelled label={label} error={error} id={id}>
      <select id={id} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
        className={control} {...props}>{children}</select>
    </Labelled>
  )
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-card border border-border bg-surface p-5">
      {title && <h2 className="mb-4 text-base font-semibold">{title}</h2>}
      {children}
    </section>
  )
}

export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {action}
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-border p-8 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-2 text-sm text-muted">{children}</div>}
    </div>
  )
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  return <p role="alert" className="rounded-control border border-danger p-3 text-sm text-danger">{children}</p>
}
