import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl text-sm font-semibold transition-all duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F46] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-[#0B1F46] text-white hover:bg-[#132f66] shadow-xs",
        brand: "bg-[#0B1F46] text-white hover:bg-[#132f66] shadow-xs",
        dark: "bg-[#0B1F46] text-white hover:bg-[#132f66] shadow-xs",
        soft: "bg-[#F5F7FB] text-[#0B1F46] hover:bg-slate-200/80",
        outline: "border border-slate-200 bg-white text-[#0B1F46] hover:bg-[#F5F7FB] hover:border-slate-300",
        ghost: "text-slate-700 hover:bg-slate-100 hover:text-[#0B1F46]",
        destructive: "bg-red-600 text-white hover:bg-red-700 shadow-xs",
        warning: "bg-[#E5AA24] text-[#0B1F46] hover:bg-[#d69b18] shadow-xs",
        link: "text-[#0B1F46] underline-offset-4 hover:underline px-0",
      },
      size: {
        default: "h-10 px-4",
        sm: "h-9 px-3 text-xs rounded-lg",
        lg: "h-12 px-6 text-sm",
        icon: "size-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
Button.displayName = "Button";
