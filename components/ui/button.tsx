import { ReactNode } from "react";

type ButtonProps = {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "destructive"; // ✅ add this
};

export function Button({
  children,
  className = "",
  onClick,
  variant,
}: ButtonProps) {
  const base = "px-4 py-2 rounded-md text-white";
  const styles =
    variant === "secondary"
      ? "bg-gray-500"
      : variant === "destructive"
      ? "bg-red-600"
      : "bg-blue-600";

  return (
    <button onClick={onClick} className={`${base} ${styles} ${className}`}>
      {children}
    </button>
  );
}