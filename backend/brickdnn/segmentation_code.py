"""The training part of the script of a segmentation network (see codegen.py): the pairs of
an ``images`` and a ``masks`` folder, a split that keeps groups together, the loss, IoU and
Dice without the background, the weights of the best epoch, and a mask for a new image."""

from __future__ import annotations

# The names the script defines, besides those of codegen.SCRIPT_NAMES.
SEGMENTATION_NAMES = {
    "BACKGROUND",
    "BINARY",
    "CHANNELS",
    "DataLoader",
    "Dataset",
    "HEIGHT",
    "IGNORE",
    "Image",
    "Masks",
    "Path",
    "WIDTH",
    "find_pairs",
    "load_image",
    "load_mask",
    "mask_scores",
    "np",
    "pixel_weights",
    "predict_mask",
    "predicted_classes",
    "split_pairs",
}

HEADER = """\
CHANNELS, HEIGHT, WIDTH = [[CHANNELS]], [[HEIGHT]], [[WIDTH]]  # every image is resized to this
NUM_CLASSES = [[CLASSES]]
BINARY = [[BINARY]]  # one output channel: the score of class 1 (above 0: class 1)
# The class that IoU and Dice leave out: the background covers most pixels and is easy to
# predict, so with it a poor mask looks good. None: every class counts.
BACKGROUND = 0
IGNORE = 255  # mask pixels with this value do not count
[[LOSS]]"""

TEMPLATE = '''\
# --------------------------------------------------------------------------- #
# Training on images and masks, and masks for new images
# --------------------------------------------------------------------------- #

[[HEADER]]


def load_image(path: Path) -> torch.Tensor:
    """An image as a tensor (channels, height, width) with values from -1 to 1."""
    image = Image.open(path).convert("RGB" if CHANNELS == 3 else "L")
    pixels = np.array(image.resize((WIDTH, HEIGHT), Image.BILINEAR), dtype=np.float32)
    pixels = pixels.transpose(2, 0, 1) if CHANNELS == 3 else pixels[None]
    return (torch.from_numpy(pixels) / 255 - 0.5) / 0.5


def load_mask(path: Path) -> torch.Tensor:
    """The class of every pixel: a mask holds class indices, or with two classes black (0)
    and white (255)."""
    mask = Image.open(path)
    if mask.mode == "1":
        mask = mask.convert("L")
    if mask.mode in ("RGB", "RGBA", "CMYK", "LA"):
        raise SystemExit(f"{path}: save the masks as PNG files with one class index per pixel.")
    values = np.array(mask.resize((WIDTH, HEIGHT), Image.NEAREST)).astype(np.int64)
    if NUM_CLASSES == 2 and not (values == 1).any():
        values[values == 255] = 1
    if ((values >= NUM_CLASSES) & (values != IGNORE)).any():
        raise SystemExit(f"{path}: the classes of a mask are 0 to {NUM_CLASSES - 1}.")
    return torch.from_numpy(values)


class Masks(Dataset):
    """Images with their masks, read when they are needed."""

    def __init__(self, pairs: list[tuple[Path, Path]]) -> None:
        self.pairs = pairs

    def __len__(self) -> int:
        return len(self.pairs)

    def __getitem__(self, index: int) -> tuple[torch.Tensor, torch.Tensor]:
        image, mask = self.pairs[index]
        return load_image(image), load_mask(mask)


def find_pairs(folder: Path) -> list[tuple[Path, Path]]:
    """The images in ``images`` with the masks of the same name in ``masks`` (a mask may
    also be called ``<name>_mask``)."""
    masks = {path.stem.removesuffix("_mask"): path for path in (folder / "masks").glob("*.*")}
    images = sorted((folder / "images").glob("*.*"))
    pairs = [(path, masks[path.stem]) for path in images if path.stem in masks]
    if not pairs:
        raise SystemExit(f"{folder} needs images/ and masks/ with files of the same name.")
    return pairs


def split_pairs(folder: Path, seed: int) -> tuple[list, list]:
    """The training and the validation pairs: the folders ``train`` and ``val`` (each with
    ``images`` and ``masks``), or about 20 % of the images for validation. Images whose names
    start with the same group and two underscores (patient01__frame001.png) stay together:
    images of one patient or video look alike, and in both parts they would make the result
    look better than it is."""
    if (folder / "train").is_dir() and (folder / "val").is_dir():
        return find_pairs(folder / "train"), find_pairs(folder / "val")
    pairs = find_pairs(folder)
    if len(pairs) < 4:
        raise SystemExit("At least 4 images are needed (training + validation).")
    groups = [image.stem.partition("__")[0] for image, _ in pairs]
    names = sorted(set(groups))
    if len(names) < 3:
        groups = names = [image.stem for image, _ in pairs]  # no groups: every image alone
    generator = torch.Generator().manual_seed(seed)
    held_out: set[str] = set()
    for index in torch.randperm(len(names), generator=generator).tolist()[:-1]:
        if sum(group in held_out for group in groups) >= max(1, len(pairs) // 5):
            break
        held_out.add(names[index])
    print(f"{len(names)} groups of images, {len(held_out)} of them for validation")
    parts = zip(pairs, groups)
    train_pairs, val_pairs = [], []
    for pair, group in parts:
        (val_pairs if group in held_out else train_pairs).append(pair)
    return train_pairs, val_pairs


[[LOSS_CODE]]


def predicted_classes(outputs: torch.Tensor) -> torch.Tensor:
    """The class of every pixel: the one with the highest score."""
    return (outputs[:, 0] > 0).long() if BINARY else outputs.argmax(dim=1)


def mask_scores(matrix: torch.Tensor) -> tuple[float, float]:
    """IoU and Dice from a confusion matrix (rows: true class): the means over the classes
    that occur, without the background. 0 if there is nothing but background."""
    hits, both = matrix.diagonal().double(), (matrix.sum(dim=0) + matrix.sum(dim=1)).double()
    counts = both > 0
    if BACKGROUND is not None:
        counts[BACKGROUND] = False
    if not counts.any():
        return 0.0, 0.0
    hits, both = hits[counts], both[counts]
    return (hits / (both - hits)).mean().item(), (2 * hits / both).mean().item()


def train(
    model: nn.Module,
    folder: Path,
    epochs: int,
    batch_size: int,
    lr: float,
    seed: int,[[RUN_PARAM]]
) -> None:
    """Train on the images of ``folder`` and measure the validation images after every epoch.
    The model ends with the weights of the epoch with the best validation IoU."""
    train_pairs, val_pairs = split_pairs(folder, seed)
    train_loader = DataLoader(
        Masks(train_pairs),
        batch_size=batch_size,
        shuffle=True,
        drop_last=len(train_pairs) > batch_size,
        generator=torch.Generator().manual_seed(seed),
    )
    val_loader = DataLoader(Masks(val_pairs), batch_size=batch_size)

    if torch.cuda.is_available():
        device = "cuda"
    elif torch.backends.mps.is_available():
        device = "mps"
    else:
        device = "cpu"
    print(f"Training on {device}: {len(train_pairs)} images, {len(val_pairs)} for validation")
    model.to(device)
    loss_fn = make_loss([mask for _, mask in train_pairs], device)
    optimizer = torch.optim.Adam(model.parameters(), lr=lr)

    prefix = "val_" if BACKGROUND is None else "val_fg_"  # fg: the foreground
    best: dict[str, float] = {}
    best_weights = None
    for epoch in range(1, epochs + 1):
        model.train()
        train_loss, seen = 0.0, 0
        for images, masks in train_loader:
            images, masks = images.to(device), masks.to(device)
            optimizer.zero_grad()
            loss = loss_fn(model(images), masks)
            loss.backward()
            optimizer.step()
            train_loss += loss.item() * len(images)
            seen += len(images)

        model.eval()
        val_loss = 0.0
        matrix = torch.zeros(NUM_CLASSES * NUM_CLASSES, dtype=torch.long)
        with torch.no_grad():
            for images, masks in val_loader:
                outputs = model(images.to(device))
                val_loss += loss_fn(outputs, masks.to(device)).item() * len(images)
                found = predicted_classes(outputs).cpu()
                valid = masks != IGNORE
                pairs = masks[valid] * NUM_CLASSES + found[valid]
                matrix += torch.bincount(pairs, minlength=NUM_CLASSES * NUM_CLASSES)
        iou, dice = mask_scores(matrix.view(NUM_CLASSES, NUM_CLASSES))
        scores = {
            "train_loss": train_loss / max(seen, 1),
            "val_loss": val_loss / len(val_pairs),
            f"{prefix}iou": iou,
            f"{prefix}dice": dice,
        }
        print(
            f"Epoch {epoch:3d}/{epochs}  train loss {scores['train_loss']:.4f}"
            f"  val loss {scores['val_loss']:.4f}  val IoU {iou:.1%}  val Dice {dice:.1%}"
        )
[[LOG_EPOCH]]        if not best or iou > best[f"{prefix}iou"]:
            best = {"best_epoch": epoch, **scores}
            best_weights = {name: value.clone() for name, value in model.state_dict().items()}

    if best_weights is not None:
        model.load_state_dict(best_weights)
        print(f"Best epoch: {best['best_epoch']} (validation IoU {best[f'{prefix}iou']:.1%})")
[[LOG_END]]    model.cpu()


def save_model(model: nn.Module, path: str) -> None:
    torch.save({"state_dict": model.state_dict()}, path)
    print(f"Saved the weights to {path}")


def predict_mask(model: nn.Module, path: str, image_path: Path) -> None:
    """Save the predicted mask of an image next to it: class indices as grey values, or black
    and white for two classes."""
    checkpoint = torch.load(path, map_location="cpu", weights_only=True)
    # Weights trained in Brick DNN need images prepared with the values of their training data.
    if "state_dict" not in checkpoint:
        raise SystemExit(f"{path} was not saved by this script: --data writes it.")
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()
    with torch.no_grad():
        classes = predicted_classes(model(load_image(image_path).unsqueeze(0)))[0]
    for index in range(NUM_CLASSES):
        print(f"Class {index}: {(classes == index).float().mean().item():.1%} of the pixels")
    values = classes * 255 if NUM_CLASSES == 2 else classes
    mask = Image.fromarray(values.to(torch.uint8).numpy())
    target = image_path.with_name(f"{image_path.stem}_mask.png")
    mask.resize(Image.open(image_path).size, Image.NEAREST).save(target)
    print(f"Saved the mask to {target}")'''

# make_loss() for the losses of a segmentation (training/segmetrics.SegmentationLoss).
LOSS_CODE = '''\
def pixel_weights(masks: list[Path]) -> torch.Tensor | None:
    """The weight of every class in the loss. "balanced": n / (k * count) from the
    pixels of the training masks (k: the classes that occur)."""
    if CLASS_WEIGHTS is None:
        return None
    if CLASS_WEIGHTS != "balanced":
        return torch.tensor(CLASS_WEIGHTS, dtype=torch.float32)
    counts = torch.zeros(NUM_CLASSES)
    for path in masks:
        mask = load_mask(path)
        counts += torch.bincount(mask[mask != IGNORE], minlength=NUM_CLASSES)
    weights = counts.sum() / (int((counts > 0).sum()) * counts.clamp(min=1))
    weights[counts == 0] = 1.0
    return weights


def make_loss(masks: list[Path], device: str):
    """The loss function LOSS. The Dice loss is one minus the Dice score of the predicted
    probabilities (the mean over the classes), the other ones are means over the pixels."""
    weight = pixel_weights(masks)
    if weight is not None:
        weight = weight.to(device)
        print("Class weights:", [round(w, 4) for w in weight.tolist()])

    def loss_fn(outputs: torch.Tensor, targets: torch.Tensor) -> torch.Tensor:
        if BINARY:  # the same as two channels: 0 for class 0, the score for class 1
            outputs = torch.cat([torch.zeros_like(outputs), outputs], dim=1)
        valid = targets != IGNORE
        if not valid.any():
            return outputs.sum() * 0.0
        labels = targets.clamp(max=NUM_CLASSES - 1)
        if LOSS == "focal":  # pixels the network is sure about count less
            log_p = outputs.log_softmax(dim=1).gather(1, labels.unsqueeze(1))[:, 0]
            pixels = -((1 - log_p.exp()).clamp(min=0) ** FOCAL_GAMMA) * log_p
            if weight is not None:
                pixels = pixels * weight[labels]
            return pixels[valid].mean()
        loss = torch.zeros((), device=outputs.device)
        if LOSS != "dice":
            loss = nn.functional.cross_entropy(
                outputs, targets, weight=weight, ignore_index=IGNORE
            )
        if LOSS in ("dice", "cross_entropy_dice"):
            known = valid.unsqueeze(1).float()
            predicted = outputs.softmax(dim=1) * known
            classes = nn.functional.one_hot(labels, NUM_CLASSES)
            true = classes.permute(0, 3, 1, 2).float() * known
            if BINARY:
                predicted, true = predicted[:, 1:], true[:, 1:]
            overlap = (predicted * true).sum(dim=(0, 2, 3))
            sizes = predicted.sum(dim=(0, 2, 3)) + true.sum(dim=(0, 2, 3))
            loss = loss + 1 - ((2 * overlap + 1) / (sizes + 1)).mean()
        return loss

    return loss_fn'''
