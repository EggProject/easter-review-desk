import logo from "@easter-review-desk/theme-boot/assets/logo.svg"
import inverseLogo from "@easter-review-desk/theme-boot/assets/logo-inverse.svg"
import mark from "@easter-review-desk/theme-boot/assets/mark.svg"

interface ReviewDeskLogoProps {
  readonly variant: "mark" | "wordmark"
  readonly className: string
}

export function ReviewDeskLogo({ variant, className }: ReviewDeskLogoProps) {
  if (variant === "mark") {
    return (
      <svg aria-hidden="true" fill="none" className={className} viewBox="0 0 128 128">
        <image href={mark} width="100%" height="100%" />
      </svg>
    )
  }
  return (
    <svg aria-hidden="true" fill="none" className={className} viewBox="0 0 538 128">
      <image href={logo} width="100%" height="100%" className="dark:hidden" />
      <image href={inverseLogo} width="100%" height="100%" className="hidden dark:block" />
    </svg>
  )
}
