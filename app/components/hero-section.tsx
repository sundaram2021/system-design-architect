"use client";

import { motion } from "framer-motion";
import { HiOutlineLibrary } from "react-icons/hi";

import { PlanControls } from "./plan-controls";

export function HeroSection({ showLogin, onOpen }: { showLogin: boolean; onOpen: () => void }) {
    return (
        <div className="flex flex-col items-center justify-center h-full w-full relative overflow-hidden">
            <div className="absolute top-1/4 left-1/4 w-[50%] h-[50%] border border-white/5 pointer-events-none" />
            <div className="absolute top-1/3 left-1/3 w-[33%] h-[33%] border border-white/5 pointer-events-none" />

            <motion.div
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: "easeOut" }}
                className="text-center z-10 w-full px-4"
            >
                <div className="flex justify-center mb-8">
                    <div className="p-4 bg-white/5 border border-border rounded-2xl">
                        <HiOutlineLibrary className="text-5xl text-accent animate-pulse" />
                    </div>
                </div>

                <h1 className="text-4xl md:text-6xl xl:text-8xl font-black tracking-tighter text-foreground mb-4 uppercase">
                    Design <span className="text-transparent bg-clip-text bg-gradient-to-r from-accent to-orange-400">Void</span>
                </h1>
                <p className="text-foreground/40 text-sm md:text-base max-w-xl mx-auto font-light tracking-[0.2em] uppercase mb-8">
                    Conceptualizing the Future of Architecture with AI
                </p>

                {showLogin ? <div className="max-w-xs mx-auto"><PlanControls /></div> : (
                    <button className="text-xs text-accent tracking-widest uppercase" onClick={onOpen}>
                        Describe your system in the sidebar
                    </button>
                )}
            </motion.div>

            <div className="hidden lg:block absolute top-10 left-10 text-[10px] text-foreground/20 font-mono space-y-1">
                <p>PROJECT: ARCH-ALPHA</p>
                <p>COORDINATES: 40.7128 N, 74.0060 W</p>
                <p>SCALE: 1:500</p>
            </div>

            <div className="hidden lg:block absolute bottom-10 right-10 text-[10px] text-foreground/20 font-mono text-right space-y-1">
                <p>ENGINE: NEXUS-CORE</p>
                <p>STATUS: IDLE</p>
                <p>MEMORY: OPTIMIZED</p>
            </div>
        </div>
    );
}
