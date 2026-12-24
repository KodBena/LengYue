"""
Position-normalization Port — the Chess-adoption seam.

A "normalizer" turns raw domain content (an SGF for Go, a PGN for Chess,
whatever a future domain needs) into a canonical form plus a content
hash. The canonical form is what the database stores; the hash is what
detects duplicate positions across uploads. The "raw content" the user
typed is preserved separately on game_source for audit purposes — see
CardService.create_card.

This module defines:

- CanonicalPosition: the domain value pairing canonical content with its
  SHA-256 digest; the model rejects a digest that does not identify that
  content.
- NormalizedPosition: CanonicalPosition plus side-band metadata. Services
  pass this complete value to the persistence boundary without unpacking
  the two fields that define position identity.

- PositionNormalizerPort: the Protocol any normalizer implementation
  must satisfy. Go's implementation (domain/sgf_normalizer.py) wraps
  the existing normalize_sgf function. A Chess adoption would write
  a PgnNormalizer in the same shape; no other code needs to change.

The Port is a regular Protocol, not a typeclass-in-waiting: there's
only one operation (normalize) and no additional laws beyond "pure
function, no I/O, deterministic output for the same input." Most
normalizers will satisfy that trivially.

Why this lives in `domain/` rather than `adapters/`: the Port itself
is domain contract; the adapter (SgfNormalizer) is technically
domain-specific infrastructure. Per the Shape-C architecture that
item 34 will formalize, Chess adoption would add a sibling
`domains/chess/pgn_normalizer.py` rather than touching the abstract
Port. For now the flat `domain/` directory holds both — item 34
can split if needed.
"""
import hashlib
from typing import Any, Dict, Protocol

from pydantic import BaseModel, ConfigDict, Field, model_validator


class CanonicalPosition(BaseModel):
    """A canonical content value paired with its validated SHA-256 identity."""

    model_config = ConfigDict(frozen=True)

    canonical_content: str
    content_hash: bytes = Field(min_length=32, max_length=32)

    @model_validator(mode="after")
    def digest_matches_content(self) -> "CanonicalPosition":
        expected = hashlib.sha256(self.canonical_content.encode("utf-8")).digest()
        if self.content_hash != expected:
            raise ValueError(
                "content_hash must be the SHA-256 digest of canonical_content"
            )
        return self


class NormalizedPosition(CanonicalPosition):
    """
    The result of normalizing raw content into a canonical form.

    The canonical content and digest are inherited as one validated
    value; metadata is the side-band domain-specific information the
    orchestrating service may use but the canonical form does not include.
    """
    metadata: Dict[str, Any]


class PositionNormalizerPort(Protocol):
    """
    The contract CardService.create_card depends on.

    Any class whose `normalize(raw_content) -> NormalizedPosition`
    method matches this signature satisfies the Port. The method is
    synchronous — normalization is CPU work, not I/O, and wrapping it
    in `async def` would be a lie to the type system.

    A Chess-adoption test fake looks like:

        class FakePgnNormalizer:
            def normalize(self, raw_content: str) -> NormalizedPosition:
                canonical = raw_content.strip()
                return NormalizedPosition(
                    canonical_content=canonical,
                    content_hash=hashlib.sha256(canonical.encode("utf-8")).digest(),
                    metadata={"white": "Kasparov", "black": "Deep Blue"},
                )

    Real implementations strip variations, normalize move representation,
    and extract structural metadata — but the *contract* is just:
    "raw in, canonical + hash + side-band out."
    """

    def normalize(self, raw_content: str) -> NormalizedPosition:
        """
        Turn raw content into its canonical form plus content hash
        and side-band metadata.

        Raises:
            ValueError: if the raw content is malformed. (A future
                sweep will replace this with a domain-specific error
                type; for now, raw ValueError is preserved to match
                the existing `normalize_sgf` signature.)
        """
        ...
