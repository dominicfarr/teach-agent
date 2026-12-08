# Resolves edge-case ambiguity by enumerating fields, not just picking a distinct label

On a second pass, Dom closed the exact edge case flagged in [[0001-distinguishes-tool-descriptions-by-key-noun]] ("last login time: profile or activity?") by enumerating Profile's concrete fields (name, email, plan tier, signup date) and Activity's scope ("all recent actions and events") — since login isn't in Profile's fixed list, it falls into Activity by exclusion, without being told to do this explicitly.

**Implication:** the deeper point — a distinguishing *label* is necessary but not sufficient; enumerating what's included/excluded is what actually closes edge cases — landed under light nudging. Future lessons don't need to re-teach this; can assume Dom will reach for enumeration, not just a better noun, when pushed on an ambiguous case.
