import SwiftUI
import WidgetKit

// Palette: white / graphite with a single cobalt accent. No colored side bars.
private let cobalt = Color(red: 0x2F / 255, green: 0x5B / 255, blue: 0xFF / 255)
private let openURL = URL(string: "archcampus://open/dashboard")!
private let emptyText = "앱을 열어 시간표를 불러오세요"

struct ArchEntry: TimelineEntry {
    let date: Date
    let snapshot: ArchSnapshot?
}

struct ArchProvider: TimelineProvider {
    func placeholder(in context: Context) -> ArchEntry {
        ArchEntry(date: Date(), snapshot: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (ArchEntry) -> Void) {
        completion(ArchEntry(date: Date(), snapshot: ArchSnapshot.load()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<ArchEntry>) -> Void) {
        let now = Date()
        let snapshot = ArchSnapshot.load()
        var entries = [ArchEntry(date: now, snapshot: snapshot)]
        if let snapshot {
            entries += ArchState.refreshDates(snapshot, after: now).map { ArchEntry(date: $0, snapshot: snapshot) }
        }
        // After the last entry (midnight) ask for a fresh timeline.
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

// MARK: - Shared pieces

private struct ClassBlock: View {
    let state: ArchState
    var compact = false

    var body: some View {
        switch state.slot {
        case .current(let item):
            block(label: "지금 수업", item: item, time: "\(Kst.clock(item.start))–\(Kst.clock(item.end))", accent: true)
        case .next(let item, let dayLabel):
            let time = [dayLabel, Kst.clock(item.start)].compactMap { $0 }.joined(separator: " ")
            block(label: "다음 수업", item: item, time: time, accent: false)
        case .none:
            VStack(alignment: .leading, spacing: 4) {
                Text("수업").font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                Text("예정된 수업이 없어요").font(.subheadline.weight(.medium)).foregroundStyle(.primary)
            }
        }
    }

    private func block(label: String, item: ArchSnapshot.ClassItem, time: String, accent: Bool) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label).font(.caption2.weight(.semibold)).foregroundStyle(accent ? cobalt : .secondary)
            Text(item.name)
                .font(compact ? .subheadline.weight(.semibold) : .headline)
                .foregroundStyle(.primary)
                .lineLimit(2) // two lines so long names are not cut after a few letters
                .minimumScaleFactor(0.85)
            Text(time).font(.caption).monospacedDigit().foregroundStyle(.secondary)
            if let room = item.room, !room.isEmpty {
                Text(room).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
        }
    }
}

private struct EmptyState: View {
    var body: some View {
        Text(emptyText)
            .font(.footnote.weight(.medium))
            .foregroundStyle(.secondary)
            .multilineTextAlignment(.leading)
    }
}

private extension View {
    /// iOS 17 requires containerBackground; earlier systems use a plain background.
    @ViewBuilder func archBackground() -> some View {
        if #available(iOS 17.0, *) {
            containerBackground(Color(.systemBackground), for: .widget)
        } else {
            background(Color(.systemBackground))
        }
    }
}

// MARK: - Families

private struct SmallView: View {
    let entry: ArchEntry

    var body: some View {
        Group {
            if let snapshot = entry.snapshot {
                let state = ArchState.compute(snapshot, at: entry.date)
                VStack(alignment: .leading, spacing: 0) {
                    ClassBlock(state: state, compact: true)
                    Spacer(minLength: 4)
                    if let dDay = state.dDay {
                        Text(dDay).font(.footnote.weight(.bold)).foregroundStyle(cobalt)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            } else {
                EmptyState().frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        }
        .archBackground()
    }
}

private struct MediumView: View {
    let entry: ArchEntry

    var body: some View {
        Group {
            if let snapshot = entry.snapshot {
                let state = ArchState.compute(snapshot, at: entry.date)
                HStack(alignment: .top, spacing: 16) {
                    ClassBlock(state: state).frame(maxWidth: .infinity, alignment: .leading)
                    Divider()
                    VStack(alignment: .leading, spacing: 10) {
                        reviewRow(state)
                        deadlineRow(state)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            } else {
                EmptyState().frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        }
        .archBackground()
    }

    private func reviewRow(_ state: ArchState) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("오늘 복습").font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
            if let due = state.reviewDue {
                Text("\(due)개").font(.title3.weight(.semibold)).foregroundStyle(due > 0 ? cobalt : .primary)
            } else {
                Text("앱을 열어 새로고침").font(.caption).foregroundStyle(.secondary)
            }
        }
    }

    @ViewBuilder
    private func deadlineRow(_ state: ArchState) -> some View {
        if let dDay = state.dDay {
            VStack(alignment: .leading, spacing: 2) {
                Text(state.examTitle ?? "시험").font(.caption2.weight(.semibold)).foregroundStyle(.secondary).lineLimit(1)
                Text(dDay).font(.title3.weight(.semibold)).foregroundStyle(.primary)
            }
        } else if let deadline = state.deadline {
            VStack(alignment: .leading, spacing: 2) {
                Text("마감").font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                Text(deadline.title).font(.footnote.weight(.medium)).foregroundStyle(.primary).lineLimit(2)
            }
        }
    }
}

private struct LockScreenView: View {
    let entry: ArchEntry

    var body: some View {
        Group {
            if let snapshot = entry.snapshot {
                let state = ArchState.compute(snapshot, at: entry.date)
                VStack(alignment: .leading, spacing: 1) {
                    switch state.slot {
                    case .current(let item), .next(let item, _):
                        Text(item.name).font(.headline).lineLimit(2)
                        Text([Kst.clock(item.start), item.room].compactMap { $0 }.joined(separator: " · "))
                            .font(.caption)
                    case .none:
                        if let dDay = state.dDay {
                            Text(state.examTitle ?? "시험").font(.headline).lineLimit(1)
                            Text(dDay).font(.caption)
                        } else {
                            Text("예정된 수업이 없어요").font(.headline)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                Text(emptyText).font(.caption)
            }
        }
        .archBackground()
    }
}

struct ArchWidgetEntryView: View {
    @Environment(\.widgetFamily) private var family
    let entry: ArchEntry

    var body: some View {
        switch family {
        case .systemMedium: MediumView(entry: entry)
        case .accessoryRectangular: LockScreenView(entry: entry)
        default: SmallView(entry: entry)
        }
    }
}

@main
struct ArchWidgetBundle: Widget {
    let kind = "ArchWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: ArchProvider()) { entry in
            ArchWidgetEntryView(entry: entry).widgetURL(openURL)
        }
        .configurationDisplayName("arch-campus")
        .description("지금·다음 수업, 오늘 복습, 가까운 마감을 한눈에 봐요.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}
