# Alpha 2 R3 packaging

This branch is for packaging the exact test build only. The tag and the installer point to [the separate release commit](https://github.com/MrMints/ptu_1.05/tree/a11c8da6014fb9d83f8c99d5f38427ce1153f3da). Do not merge this branch into master or the development branch.

The original ZIP stores 6,299 media files uncompressed. They already exist in this repository at `053bb426446f8d0fc8bbbeb717bdc8afeddc7f54`. The 13 installer parts contain all remaining ZIP bytes in order, including the compressed runtime, compendiums, headers and directory. The media index lists the insertion offset in the concatenated parts, file path, size and Git object ID for each omitted media file. This preserves the original compression and avoids storing a second copy of over a gigabyte of assets.

To verify locally, check out that media commit separately and run `python3 assembly/assemble.py /path/to/media-checkout` with Python 3.11+ from the root of this packaging branch. Use an empty output location for system.zip. The script validates every input, assembles the ZIP, compares its SHA-256, then checks the archive and manifest. It never runs packaged game code. Use the attached release assets for installation.
