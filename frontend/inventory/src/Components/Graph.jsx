import StationaryChart from "./StationaryChart";

export default function Graph() {
    return (
        <div>
            <div className="rounded-2xl bg-[var(--second-background-color)] p-10 text-center shadow-sm">
                <StationaryChart />
            </div>
        </div>
    );
}