"use client";

import { motion } from "framer-motion";
import { HiOutlineUser } from "react-icons/hi";
import { RiRobot2Line } from "react-icons/ri";
import type { Message } from "@/app/lib/schemas/message";

interface MessageBubbleProps {
  message: Message;
}

export function MessageBubble({ message }: MessageBubbleProps) {
  if (message.type === "user") {
    return (
      <motion.div
        initial={{ opacity: 0, x: 20 }}
        animate={{ opacity: 1, x: 0 }}
        className="flex justify-end gap-3"
      >
        <div className="max-w-[85%] p-4 bg-accent/10 border border-accent/20 rounded-lg rounded-br-none">
          <p className="text-sm wrap-anywhere text-foreground">{message.content}</p>
        </div>
        <div className="flex-shrink-0 w-8 h-8 rounded-full bg-accent/20 border border-accent/30 flex items-center justify-center">
          <HiOutlineUser className="text-accent text-lg" />
        </div>
      </motion.div>
    );
  }

  if (message.type === "system") {
    if (!message.content || message.content.trim() === "") {
      return null;
    }
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="flex items-start gap-3 py-1"
      >
        <div className="w-7 h-7 shrink-0 rounded-full bg-foreground/10 flex items-center justify-center">
          <RiRobot2Line className="text-accent text-sm" />
        </div>
        <p className="text-sm leading-6 text-zinc-300">{message.content}</p>
      </motion.div>
    );
  }

  return null;
}
