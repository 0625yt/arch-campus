import SwiftUI
import UIKit
import WidgetKit

// Palette follows docs/design/SOFT-MOTION.md: white, ink text, the logo blue (#3a69e4, 4.86:1 on
// white) for state words only. One clay block is the only picture. No dots, no colored side bars.
private let cobalt = Color(UIColor { traits in
    traits.userInterfaceStyle == .dark
        ? UIColor(red: 0x8F / 255, green: 0xB0 / 255, blue: 0xFF / 255, alpha: 1) // #8FB0FF on dark
        : UIColor(red: 0x3A / 255, green: 0x69 / 255, blue: 0xE4 / 255, alpha: 1) // #3a69e4 on white
})
private let openURL = URL(string: "archcampus://open/dashboard")!
private let reviewURL = URL(string: "archcampus://open/dashboard/review/today")!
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
                Text("\(due)문제").font(.title3.weight(.semibold)).foregroundStyle(due > 0 ? cobalt : .primary)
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
                        Text([Kst.clock(item.start), item.room].compactMap { $0 }.joined(separator: "  "))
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

// MARK: - Today's review

/// What the review widget says, from the same snapshot as the timetable widget.
private enum ReviewStatus {
    case due(Int, ArchSnapshot.ReviewQuestion?)
    case done
    case stale // snapshot from another day: the count would be wrong
    case signedOut

    init(_ entry: ArchEntry) {
        guard let snapshot = entry.snapshot else { self = .signedOut; return }
        let state = ArchState.compute(snapshot, at: entry.date)
        switch state.reviewDue {
        case .none: self = .stale
        case .some(let due) where due > 0: self = .due(due, state.reviewQuestion)
        default: self = .done
        }
    }
}

private struct ReviewEntryView: View {
    @Environment(\.widgetFamily) private var family
    let entry: ArchEntry

    var body: some View {
        let status = ReviewStatus(entry)
        switch family {
        case .accessoryCircular: ReviewCircular(status: status).archBackground()
        case .accessoryInline: ReviewInline(status: status)
        case .accessoryRectangular: ReviewRectangular(status: status).archBackground()
        case .systemMedium: ReviewMedium(status: status).archBackground()
        default: ReviewSmall(status: status).archBackground()
        }
    }
}

private func reviewMessage(_ status: ReviewStatus) -> String {
    switch status {
    case .due(let count, _): return "\(count)문제 남았어요"
    case .done: return "오늘 복습을 다 했어요"
    case .stale: return "앱을 열어 새로고침"
    case .signedOut: return "앱에서 로그인해 주세요"
    }
}

private struct ReviewClay: View {
    let status: ReviewStatus
    var size: CGFloat

    var body: some View {
        let done: Bool = { if case .done = status { return true } else { return false } }()
        Image(done ? "ReviewClayDone" : "ReviewClayDue")
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

private struct ReviewSmall: View {
    let status: ReviewStatus

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top) {
                Text("오늘 복습").font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                Spacer(minLength: 0)
                ReviewClay(status: status, size: 46)
            }
            Spacer(minLength: 2)
            if case .due(let count, let question) = status {
                Text("\(count)").font(.system(size: 34, weight: .semibold, design: .rounded)).foregroundStyle(cobalt)
                    .monospacedDigit()
                Text(question?.topic ?? "문제 남았어요")
                    .font(.caption.weight(.medium)).foregroundStyle(.secondary).lineLimit(1)
            } else {
                Text(reviewMessage(status)).font(.subheadline.weight(.semibold)).foregroundStyle(.primary)
                    .lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

private struct ReviewMedium: View {
    let status: ReviewStatus

    var body: some View {
        HStack(alignment: .center, spacing: 14) {
            ReviewClay(status: status, size: 84)
            VStack(alignment: .leading, spacing: 4) {
                Text("오늘 복습").font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                if case .due(let count, let question) = status {
                    Text("\(count)문제").font(.title3.weight(.semibold)).foregroundStyle(cobalt)
                    if let question {
                        Text(question.text)
                            .font(.footnote.weight(.medium)).foregroundStyle(.primary)
                            .lineLimit(3)
                            .privacySensitive()
                    }
                } else {
                    Text(reviewMessage(status)).font(.headline).foregroundStyle(.primary).lineLimit(2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

private struct ReviewRectangular: View {
    let status: ReviewStatus

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            if case .due(let count, let question) = status {
                Text("오늘 복습 \(count)문제").font(.headline).lineLimit(1)
                if let question {
                    // Shown while locked on purpose: seeing the question is the point of the widget.
                    Text(question.text).font(.caption).lineLimit(2)
                } else {
                    Text("눌러서 바로 풀어요").font(.caption)
                }
            } else {
                Text("오늘 복습").font(.headline)
                Text(reviewMessage(status)).font(.caption).lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct ReviewCircular: View {
    let status: ReviewStatus

    var body: some View {
        ZStack {
            if #available(iOS 16.0, *) { AccessoryWidgetBackground() }
            VStack(spacing: 0) {
                switch status {
                case .due(let count, _):
                    Text("\(count)").font(.system(size: 22, weight: .semibold, design: .rounded)).monospacedDigit()
                        .minimumScaleFactor(0.6)
                case .done:
                    Image(systemName: "checkmark").font(.system(size: 18, weight: .semibold))
                default:
                    Text("–").font(.system(size: 20, weight: .semibold))
                }
                Text("복습").font(.system(size: 10, weight: .medium))
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("오늘 복습, \(reviewMessage(status))")
    }
}

private struct ReviewInline: View {
    let status: ReviewStatus

    var body: some View {
        switch status {
        case .due(let count, _): Text("오늘 복습 \(count)문제")
        case .done: Text("오늘 복습 끝")
        default: Text(reviewMessage(status))
        }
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

struct ArchTimetableWidget: Widget {
    let kind = "ArchWidget" // unchanged, so widgets already placed keep working

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: ArchProvider()) { entry in
            ArchWidgetEntryView(entry: entry).widgetURL(openURL)
        }
        .configurationDisplayName("수업과 마감")
        .description("지금 수업과 다음 수업, 오늘 복습, 가까운 마감을 한눈에 봐요.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

struct ArchReviewWidget: Widget {
    let kind = "ArchReviewWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: ArchProvider()) { entry in
            ReviewEntryView(entry: entry).widgetURL(reviewURL)
        }
        .configurationDisplayName("오늘 복습")
        .description("오늘 풀 복습 문제 수와 첫 문제를 잠금화면에서 봐요. 누르면 바로 풀어요.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular, .accessoryInline])
    }
}

@main
struct ArchWidgetBundle: WidgetBundle {
    var body: some Widget {
        ArchTimetableWidget()
        ArchReviewWidget()
    }
}
