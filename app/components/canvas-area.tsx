"use client";

import { motion, AnimatePresence } from "framer-motion";
import { HeroSection } from "./hero-section";
import { LoadingState } from "./loading-state";
import dynamic from "next/dynamic";
const CanvasElement = dynamic(() => import("./canvas-element").then(mod => mod.CanvasElement), {
    ssr: false, loading: () => <LoadingState />,
});

interface CanvasAreaProps {
    state: 1 | 2 | 3;
    showLogin: boolean;
    onOpen: () => void;
}

export function CanvasArea({ state, showLogin, onOpen }: CanvasAreaProps) {
    return (
        <div className="relative w-full h-full">
            <AnimatePresence mode="wait">
                {state === 1 && (
                    <motion.div
                        key="hero"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                        className="w-full h-full"
                    >
                        <HeroSection showLogin={showLogin} onOpen={onOpen} />
                    </motion.div>
                )}

                {state === 2 && (
                    <motion.div
                        key="loading"
                        initial={{ opacity: 0, scale: 1.05 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, y: -20 }}
                        transition={{ duration: 0.15 }}
                        className="w-full h-full"
                    >
                        <LoadingState />
                    </motion.div>
                )}

                {state === 3 && (
                    <motion.div
                        key="canvas"
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2, ease: "easeOut" }}
                        className="w-full h-full"
                    >
                        <CanvasElement />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
